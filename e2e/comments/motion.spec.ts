import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { replyTo } from './reply-box.ts';

// Motion that moves what follows a change (packages/ui/src/motion): with motion on, a fold, an Unsave and an Unblock end with
// everything back in its place and nothing left inline, and a fold pressed again midway turns back. The other specs
// check what each change does; these check where the moving rows come to rest.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seeds (DATABASE_URL)');
test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const root = join(import.meta.dirname, '../..');
const seedOf = <T>(script: string): T =>
  JSON.parse(execFileSync('node', [`packages/core/src/testing/${script}`, 'e2e'], { cwd: root, encoding: 'utf8' })) as T;

/** Where `locator`'s element is, from the top of its list (so a scroll does not count). */
const top = (locator: Locator) => locator.evaluate((el) => el.getBoundingClientRect().top - el.parentElement!.getBoundingClientRect().top);
/** The inline transform or opacity left on `locator`'s elements once nothing in the page is animating. */
async function leftInline(page: Page, locator: Locator) {
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  return locator.evaluateAll((els) =>
    els.flatMap((el) => (el instanceof HTMLElement && (el.style.transform || el.style.opacity) ? [el.getAttribute('style')] : [])),
  );
}

test.describe('the comment fold', () => {
  let seed: {
    password: string;
    suffix: string;
    replier: { name: string };
    posts: { thread: string };
    comments: { first: string; second: string; third: string };
  };
  test.beforeAll(() => {
    seed = seedOf('seed-d.ts');
  });

  test('folds and opens with what follows back in place, and a second press midway turns it back', async ({ page }) => {
    await gotoHydrated(page, `/post/${seed.posts.thread}`);
    const comment = page.locator(`#comment-${seed.comments.second}`);
    const button = comment.locator('> .pb-comment__head > .pb-comment__fold');
    const main = comment.locator('> .pb-comment__main');
    // The first comment after it (not one of its replies), which the fold moves.
    await comment.evaluate((el) => {
      const later = [...document.querySelectorAll('.pb-comment')].find(
        (other) => !el.contains(other) && el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      later?.setAttribute('data-test-after', '');
    });
    // Measured from the comment's own top, so a scroll the press causes does not count.
    const below = () =>
      page.evaluate(
        (id) =>
          document.querySelector('[data-test-after]')!.getBoundingClientRect().top -
          document.getElementById(`comment-${id}`)!.getBoundingClientRect().top,
        seed.comments.second,
      );
    const thread = page.locator('.pb-thread *');
    const open = await below();

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(main).toHaveCount(0);
    // One chevron, turned a quarter towards the reading direction.
    await expect(button.locator('svg')).toHaveCSS('transform', 'matrix(0, -1, 1, 0, 0, 0)');
    expect(await leftInline(page, thread)).toEqual([]);
    const folded = await below();
    expect(folded).toBeLessThan(open);

    await button.click();
    await expect(main).toBeVisible();
    expect(await leftInline(page, thread)).toEqual([]);
    expect(await below()).toBeCloseTo(open, 0);

    // Fold, and open again while its text is still fading: it stays, whole.
    // Both presses in the page, the second two frames on, well inside the fade: the main part is still there then.
    const midway = await button.evaluate(async (el: HTMLElement) => {
      el.click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const fading = el.closest('.pb-comment')?.querySelector(':scope > .pb-comment__main')?.hasAttribute('inert') ?? false;
      el.click();
      return fading;
    });
    expect(midway).toBe(true);
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(main).not.toHaveAttribute('inert', '');
    expect(await leftInline(page, thread)).toEqual([]);
    await expect(main).toHaveCSS('opacity', '1');
    expect(await below()).toBeCloseTo(open, 0);
  });

  test('a posted reply arrives over a highlight that fades once, and comes to rest', async ({ page }) => {
    await gotoHydrated(page, '/auth/sign-in');
    await signIn(page, `@${seed.replier.name}`, seed.password);
    await landed(page, '/');
    await gotoHydrated(page, `/post/${seed.posts.thread}`);
    const { button, field, send } = replyTo(page, seed.comments.third);
    await button.click();
    // The box, and what made room for it, come to rest.
    expect(
      await leftInline(page, page.locator('main .pb-comment, main .pb-comment *:not(form *), .th-thread > *, .post-page > *')),
    ).toEqual([]);
    await field.fill(`An arriving reply ${seed.suffix}`);
    await send.click();
    const reply = page.locator(`#comment-${seed.comments.third} li.pb-comment`).first();
    await expect(reply).toHaveAttribute('data-arrived', '');
    await expect(reply).not.toHaveAttribute('data-arrived');
    expect(
      await leftInline(page, page.locator('main .pb-comment, main .pb-comment *:not(form *), .th-thread > *, .post-page > *')),
    ).toEqual([]);
    await expect(reply).toHaveCSS('opacity', '1');
  });
});

test.describe('a row that leaves', () => {
  let seed: { password: string; suffix: string; owner: string };
  test.beforeAll(() => {
    seed = seedOf('seed-saves.ts');
  });

  test('Unsave: the next row glides into the removed row’s place and comes to rest there', async ({ page }) => {
    await gotoHydrated(page, '/auth/sign-in');
    await signIn(page, `@${seed.owner}`, seed.password);
    await landed(page, '/');
    await gotoHydrated(page, '/saved');
    const rows = page.locator('.saved-list > li');
    await expect(rows).toHaveCount(20);
    const first = rows.first();
    const place = await top(first);
    const next = await rows.nth(1).getAttribute('data-saved-post');
    const title = await first.locator('.pb-post__title a').textContent();

    await page.getByRole('button', { name: `Unsave ${title}` }).click();
    await expect(rows).toHaveCount(19);
    expect(await leftInline(page, rows)).toEqual([]);
    await expect(rows.first()).toHaveAttribute('data-saved-post', next ?? '');
    expect(await top(rows.first())).toBeCloseTo(place, 0);
    // Focus went on to the row that took its place.
    await expect(rows.first().locator('.pb-post__title a')).toBeFocused();
  });
});

test.describe('a row that leaves a Mux table', () => {
  let seed: { password: string; viewers: string[]; noisy: { name: string }; friend: { name: string }; owner: { name: string } };
  test.beforeAll(() => {
    seed = seedOf('seed-e1.ts');
  });

  test('Unblock: the row fades out without showing again, and the next row comes to rest in its place', async ({ page }) => {
    await gotoHydrated(page, '/auth/sign-in');
    await signIn(page, `@${seed.viewers[0]}`, seed.password);
    await landed(page, '/');
    await gotoHydrated(page, '/settings/blocks');
    for (const name of [seed.noisy.name, seed.friend.name, seed.owner.name]) {
      await page.getByLabel('Block a person by handle').fill(`@${name}`);
      await page.getByRole('button', { name: 'Block', exact: true }).click();
      await expect(page.getByRole('status')).toContainText(`Blocked @${name}.`);
    }
    await gotoHydrated(page, '/settings/blocks?tab=people');
    const rows = page
      .getByRole('grid', { name: 'Blocked people' })
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader') });
    await expect(rows).toHaveCount(3);
    const first = rows.first();
    const place = await top(first);
    const next = await rows.nth(1).getByRole('rowheader').textContent();
    // The leaving row's opacity on every frame for as long as it is in the page.
    await first.evaluate((row) => {
      const seen: number[] = [];
      (window as unknown as { leftOpacity: number[] }).leftOpacity = seen;
      const sample = () => {
        if (!row.isConnected) return;
        seen.push(Number(getComputedStyle(row).opacity));
        requestAnimationFrame(sample);
      };
      sample();
    });

    await first.getByRole('button', { name: /^Unblock / }).click();
    await expect(rows).toHaveCount(2);
    const opacity = await page.evaluate(() => (window as unknown as { leftOpacity: number[] }).leftOpacity);
    // It faded, and from its first fading frame on it only ever grew fainter: no snap back to full opacity.
    const fading = opacity.findIndex((value) => value < 0.99);
    expect(fading).toBeGreaterThan(-1);
    expect(opacity.slice(fading).every((value, index, all) => index === 0 || value <= all[index - 1]! + 0.01)).toBe(true);
    expect(await leftInline(page, rows)).toEqual([]);
    await expect(rows.first().getByRole('rowheader')).toHaveText(next ?? '');
    expect(await top(rows.first())).toBeCloseTo(place, 0);
  });
});

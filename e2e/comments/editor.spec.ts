import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The compact Markdown editor in the reply bar and in a comment being edited, on the lane database: its tools and the server's
// preview, and a draft that is there again after Cancel. Without scripts the bar is in thread.spec.ts and comments.spec.ts.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Seed = { password: string; suffix: string; replier: { name: string }; posts: { thread: string }; comments: { second: string } };

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-d.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

const row = (page: Page, id: string) => page.locator(`#comment-${id}`);

test('Reply opens the bar; a tool, Preview, Cancel and back, and Send; then the same editor edits the comment', async ({ page }) => {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.replier.name}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, `/post/${seed.posts.thread}`);
  const bar = page.getByRole('form', { name: 'Reply' });
  const field = bar.getByRole('textbox', { name: 'Reply' });
  const bold = bar.getByRole('button', { name: 'Bold' });
  await expect(field).toHaveAttribute('placeholder', 'Add a comment');
  await expect(bold).toHaveCount(0);

  const reply = row(page, seed.comments.second)
    .locator('> .pb-comment__main > .pb-comment__actions')
    .getByRole('button', { name: 'Reply' });
  await reply.click();
  await expect(field).toBeFocused();
  await page.keyboard.type(`Half ${seed.suffix} `);
  await bold.click();
  await expect(field).toBeFocused();
  await page.keyboard.type('done');
  await expect(field).toHaveValue(`Half ${seed.suffix} **done**`);

  // The server's rendering; the tools wait, as there is no text to use them on.
  await bar.getByRole('radio', { name: 'Preview' }).click();
  await expect(bar.getByRole('region', { name: 'Preview' }).locator('strong')).toHaveText('done');
  await expect(bold).toBeDisabled();

  // Cancel closes to a line that still holds the draft, and focus is back at the comment's Reply.
  await bar.getByRole('button', { name: 'Cancel' }).click();
  await expect(reply).toBeFocused();
  await expect(bold).toHaveCount(0);
  await expect(bar.getByRole('button')).toHaveCount(0);
  await expect(field).toHaveValue(`Half ${seed.suffix} **done**`);
  // Pressed, it opens on the text and still answers the same comment.
  await field.click();
  await expect(bold).toBeVisible();
  await expect(bar).toContainText('Replying to');
  await field.press('ControlOrMeta+Enter');
  await expect(bar).toHaveAttribute('aria-busy', 'true');
  const sent = row(page, seed.comments.second)
    .locator('.pb-comment', { hasText: `Half ${seed.suffix}` })
    .last();
  await expect(sent).toBeVisible();
  // By its address: while it is edited its text is in the field, where a text filter does not look.
  const mine = page.locator(`[id="${await sent.getAttribute('id')}"]`);
  await expect(mine.locator('strong')).toHaveText('done');
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await expect(bold).toHaveCount(0);

  // The comment's own Edit is the same editor, and an edit closed without saving is there again.
  const more = mine.getByRole('button', { name: 'More actions' });
  const edit = async () => {
    await more.click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
  };
  await edit();
  const own = mine.getByRole('form', { name: 'Edit your comment' });
  const text = own.getByRole('textbox', { name: 'Edit your comment' });
  await text.fill(`Changed ${seed.suffix}`);
  await expect(own.getByRole('button', { name: 'Spoiler block' })).toBeVisible();
  await text.press('Escape');
  await expect(more).toBeFocused();
  await edit();
  await expect(text).toHaveValue(`Changed ${seed.suffix}`);
  await own.getByRole('button', { name: 'Save' }).click();
  await expect(mine.locator('.pb-comment__text').first()).toHaveText(`Changed ${seed.suffix}`);
});

test('the bar opens in one motion, takes typing during it, turns back on Escape, and opens at once under reduced motion', async ({
  page,
}) => {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.replier.name}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, `/post/${seed.posts.thread}`);
  const bar = page.getByRole('form', { name: 'Reply' });
  const field = bar.getByRole('textbox', { name: 'Reply' });
  const look = () =>
    bar.evaluate((form: HTMLElement) => {
      const row = form.querySelector<HTMLElement>('.pb-md__foot')!;
      return {
        height: form.offsetHeight,
        shown: row.checkVisibility() ? Number(getComputedStyle(row).opacity) : 0,
        // Everything in the row, which fades as one.
        parts: ['.pb-md__bar', '[role="radiogroup"]', '.pb-md__actions'].filter((part) => row.querySelector(part)).length,
        inline: [form, ...form.querySelectorAll<HTMLElement>('textarea, .pb-md, .pb-md__foot')].some((el) => el.style.length > 0),
      };
    });
  const closed = await look();
  // The tools' script is there before the press; and an opening slow enough to look at.
  await field.hover();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => {
    for (const part of ['duration', 'spring-visual-duration'])
      document.documentElement.style.setProperty(`--muxui-semantic-motion-reveal-transition-${part}`, '4s');
  });

  await field.click();
  await expect.poll(async () => (await look()).shown).toBeGreaterThan(0.05);
  const part = await look();
  expect(part).toMatchObject({ parts: 3, inline: true });
  expect(part.shown).toBeLessThan(1);
  await page.keyboard.type('One\nTwo\nThree\nFour');
  await expect(field).toHaveValue('One\nTwo\nThree\nFour');
  expect((await look()).shown).toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect.poll(look).toEqual({ ...closed, inline: false });
  await expect(field).toHaveValue('One\nTwo\nThree\nFour');
  await expect(field).toBeFocused();

  // At once, and as tall as the draft.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await field.click();
  expect(await look()).toMatchObject({ shown: 1, parts: 3, inline: false });
  expect(await field.evaluate((text) => text.scrollHeight - text.clientHeight)).toBe(0);
});

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, landed, signIn } from '../auth/support.ts';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';

// Lane B1 end to end, on the built server and the lane database: the post page for every
// viewer, the sensitive-content gate in the server-rendered HTML, voting, and the author's and
// a moderator's actions with and without JavaScript. The steps share seeded posts, so they run
// in order.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

type Seed = {
  password: string;
  secret: string;
  community: { handle: string };
  author: { name: string; actorId: string };
  moderator: { name: string };
  viewer: { name: string };
  undeclared: { name: string };
  posts: {
    plain: string;
    deletable: string;
    removable: string;
    sensitive: string;
    deleted: string;
    longThumbnail: string;
    picture: string;
    inRemovedCommunity: string;
    inDeletedCommunity: string;
  };
};

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-b1.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

const url = (id: string) => `/post/${id}`;
/** The post's More menu in its view header (post-menu.tsx). */
const more = (page: Page) => page.getByRole('navigation', { name: 'Page' }).getByRole('button', { name: /^More actions for / });

async function signedIn(page: Page, name: string) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, seed.password);
  await landed(page, '/');
}

/**
 * The server-rendered HTML as this page's session (or none) receives it, before any script
 * runs: the main resource's body, not the DOM. Through the page, not context.request, because
 * the session cookie is Secure (the instance origin is https) and the request context does not
 * send those to http://127.0.0.1.
 */
async function html(page: Page, id: string) {
  const response = await page.goto(url(id), { waitUntil: 'commit' });
  if (!response) throw new Error('no response');
  return { status: response.status(), text: await response.text(), cacheControl: response.headers()['cache-control'] };
}

/** A form post from inside the page, so the session cookie goes with it; the JSON answer says what the server decided. */
async function post(page: Page, id: string, form: Record<string, string>) {
  return page.evaluate(
    async ([target, fields]) => {
      const response = await fetch(target, { method: 'POST', body: new URLSearchParams(fields), headers: { accept: 'application/json' } });
      return { status: response.status, answer: (await response.json()) as { ok?: boolean; error?: string } };
    },
    [url(id), form] as const,
  );
}

/** Opens a post through the router in the same document, as a link inside the app does (shell/client-links.ts). */
async function openPost(page: Page, id: string) {
  await page.evaluate(
    (target) =>
      (
        window as unknown as { __TSR_ROUTER__: { navigate(to: { to: string; params: { id: string } }): Promise<void> } }
      ).__TSR_ROUTER__.navigate({
        to: '/post/$id',
        params: { id: target },
      }),
    id,
  );
}

test.describe('anyone', () => {
  test('a post page hydrates, shows the post and has no axe violations', async ({ page }) => {
    const log = recordConsole(page);
    await gotoHydrated(page, url(seed.posts.plain));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Plain post');
    await expect(page.locator('.post-text strong')).toHaveText('body');
    await expect(page.getByRole('link', { name: 'example.test' })).toHaveAttribute('href', 'https://example.test/article');
    await expect(page.getByRole('group', { name: 'Vote on this post' })).toBeVisible();
    await expectAccessible(page);
    expect(log.hydrationProblems()).toEqual([]);
  });

  for (const [what, to] of [
    ['a gated post', 'sensitive'],
    ['an ordinary post', 'plain'],
  ] as const) {
    test(`${what} keeps the columns its loading host showed, on a computer`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoHydrated(page, '/about');
      // The data answers past the router's pending delay, so the loading host shows first.
      await page.route('**/_serverFn/**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        await route.continue();
      });
      // As a link in the app opens it (shell/client-links.ts), not waiting for the navigation to end.
      await page.evaluate((href) => {
        void (window as unknown as { __TSR_ROUTER__: { navigate(to: { href: string }): Promise<void> } }).__TSR_ROUTER__.navigate({ href });
      }, url(seed.posts[to]));
      const bar = page.locator('#pb-main > .pb-frame-vh').filter({ visible: true });
      const busy = page.locator('#pb-main main[aria-busy="true"]');
      await expect(busy).toBeVisible();
      const loading = (await bar.boundingBox())!;
      await expect(busy).toHaveCount(0, { timeout: 10_000 });
      await expect(page.locator(to === 'sensitive' ? '#pb-main main.gate' : '#pb-main main.post-page')).toBeVisible();
      const loaded = (await bar.boundingBox())!;
      expect([Math.round(loaded.x), Math.round(loaded.width)]).toEqual([Math.round(loading.x), Math.round(loading.width)]);
      await expect(page.getByRole('complementary', { name: 'About this post' })).toBeVisible();
    });
  }

  test('the page is personal: never cached; an unknown post is a 404', async ({ page }) => {
    const { status, cacheControl } = await html(page, seed.posts.plain);
    expect([status, cacheControl]).toEqual([200, 'private, no-store']);
    expect((await page.request.get(url('0192f5a0-1234-7abc-8def-0123456789ab'))).status()).toBe(404);
    expect((await page.request.get('/post/not-a-post')).status()).toBe(404);
  });

  test('a deleted post is a readable tombstone with status 200', async ({ page }) => {
    const { status, text } = await html(page, seed.posts.deleted);
    expect(status).toBe(200);
    expect(text).toContain('Deleted by its author');
    expect(text).not.toContain('Deleted post');
    expect(text).not.toContain('Deleted body');
    await gotoHydrated(page, url(seed.posts.deleted));
    await expectAccessible(page);
  });

  test('a tombstone sends nothing of its author, signed out or signed in, but to staff', async ({ browser }) => {
    // The page's data goes into the HTML for hydration: what is withheld must not be in it at all.
    const as = async (name: string | null) => {
      const page = await (await browser.newContext()).newPage();
      if (name) await signedIn(page, name);
      const { text } = await html(page, seed.posts.deleted);
      await page.close();
      return text;
    };
    for (const name of [null, seed.viewer.name]) {
      const text = await as(name);
      for (const trace of [seed.author.name, seed.author.actorId]) expect(text, name ?? 'signed out').not.toContain(trace);
    }
    // A moderator of the community keeps the author, for their actions.
    expect(await as(seed.moderator.name)).toContain(seed.author.actorId);
  });

  test('a link post whose remote thumbnail URL is too long to proxy still renders, as a plain link', async ({ page }) => {
    const { status, text } = await html(page, seed.posts.longThumbnail);
    expect(status).toBe(200);
    expect(text).toContain('Long thumbnail post');
    // The card's one link, Open, to the address.
    const card = /<div class="post-link">[^]*?<\/a>/.exec(text)?.[0];
    expect(card).toMatch(/<a [^>]*href="https:\/\/example\.test\/long"/);
    expect(card).toContain('aria-label="Open example.test in a new tab"');
    // No picture: the thumbnail could not be signed, so the post loads nothing from img.example. Its own part of the page
    // only: the sidebar has the pictures of whichever communities other specs have seeded.
    const main = /<main[^]*<\/main>/.exec(text)?.[0];
    expect(main).toContain('Long thumbnail post');
    expect(main).not.toContain('<img');
  });

  test('a link post’s card is one link, Open, whose area is the whole card, over a picture that leaves no box when it fails', async ({
    page,
  }) => {
    let fails = false;
    await page.route('**/media/e2e-*.svg', (route) =>
      fails
        ? route.fulfill({ status: 404 })
        : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200"/>' }),
    );
    await page.context().route('https://example.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'There' }));
    const card = page.locator('.post-link');
    const picture = card.locator('.post-link__picture');
    const open = card.getByRole('link');
    // The link at a point of the card's box, given as fractions of it; past its edges, whatever else is there.
    const covered = (points: [number, number][]) =>
      card.evaluate((element, at) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return at.map(
          ([x, y]) => document.elementFromPoint(left + width * x, top + height * y)?.closest('a') === element.querySelector('a'),
        );
      }, points);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      fails = false;
      await gotoHydrated(page, url(seed.posts.picture));
      await expect(open).toHaveCount(1);
      await expect(open).toHaveAccessibleName('Open example.test in a new tab');
      await expect(open).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
      const [box, column, shown] = await Promise.all(
        [card, page.locator('.post-content'), picture].map(async (part) => (await part.boundingBox())!),
      );
      // A 512px picture and the frame's two lines, or a phone's whole column.
      expect(box!.width).toBeCloseTo(width === 390 ? column!.width : 514, 0);
      expect(shown!.width / shown!.height).toBeCloseTo(1.91, 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      // The picture, the address and the corner of the bar are Open; just outside the card is not.
      expect(await covered([[0.5, 0.2], [0.1, 0.9], [0.95, 0.95], [0.5, -0.02], [0.5, 1.02]])).toEqual([true, true, true, false, false]); // prettier-ignore
      await expectAccessible(page);
      // On the picture; a page opened without an opener is the context's to report.
      const [opened] = await Promise.all([page.context().waitForEvent('page'), card.click({ position: { x: 60, y: 30 } })]);
      await expect(opened).toHaveURL(/^https:\/\/example\.test\/long-address\//);
      await opened.close();
      // A picture that failed before the page hydrated: the bar alone.
      fails = true;
      await gotoHydrated(page, url(seed.posts.picture));
      await expect(picture).toBeHidden();
      const [alone, bar] = await Promise.all([card, card.locator('.post-link__bar')].map(async (part) => (await part.boundingBox())!));
      expect(alone!.height - bar!.height).toBe(2);
      expect(await covered([[0.1, 0.5]])).toEqual([true]);
    }
  });

  test('a post in a deleted community is a 404 and one in a removed community a 410, with none of its text', async ({ page }) => {
    for (const [id, gone] of [
      [seed.posts.inRemovedCommunity, 410],
      [seed.posts.inDeletedCommunity, 404],
    ] as const) {
      const { status, text } = await html(page, id);
      expect(status).toBe(gone);
      expect(text).not.toContain('Closed post');
    }
  });

  test('a signed-out viewer of a sensitive post gets the gate and none of its text in the HTML', async ({ page }) => {
    const { status, text } = await html(page, seed.posts.sensitive);
    expect(status).toBe(200);
    expect(text).not.toContain(seed.secret);
    expect(text).not.toContain('example.test');
    expect(text).toContain('This post is NSFW');
    expect(text).toContain(`/auth/sign-in?redirect=${encodeURIComponent(url(seed.posts.sensitive))}`);
    expect(text).toContain('name="robots" content="noindex"');
    await gotoHydrated(page, url(seed.posts.sensitive));
    // The shell has its own Sign in link: the gate's is the one inside the page.
    await expect(page.locator('#pb-main').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(seed.secret);
    await expectAccessible(page);
  });

  test('forms refuse cross-site posts, and a signed-out post goes to sign-in', async ({ page }) => {
    const target = url(seed.posts.plain);
    const cross = await page.request.post(target, {
      form: { intent: 'delete' },
      headers: { origin: 'https://evil.example' },
      maxRedirects: 0,
    });
    expect(cross.status()).toBe(403);
    const anonymous = await page.request.post(target, { form: { intent: 'delete' }, maxRedirects: 0 });
    expect([anonymous.status(), anonymous.headers().location]).toEqual([303, `${target}?error=auth.required`]);
  });

  test('a form post to an id that is not a uuid is a 404, and no redirect is built from it', async ({ page }) => {
    for (const id of ['not-a-post', '%0D%0Ainjected:%201']) {
      const response = await page.request.post(`/post/${id}`, { form: { intent: 'delete' }, maxRedirects: 0 });
      expect([response.status(), response.headers().location]).toEqual([404, undefined]);
    }
  });
});

test.describe('a German browser', () => {
  test.use({ locale: 'de-DE' });

  test('the post page is in English for a German browser too, and hydrates keeping the server’s date, with no axe violations', async ({
    page,
  }) => {
    const log = recordConsole(page);
    const response = await page.goto(url(seed.posts.plain), { waitUntil: 'commit' });
    // The first time printed in full: the rail's Posted (the meta line's age is a span, its date its title).
    const [, title, server] = /<time[^>]*title="([^"]*)"[^>]*>([^<]+)<\/time>/.exec((await response?.text()) ?? '') ?? [];
    await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
    await expect(page.getByRole('group', { name: 'Vote on this post' })).toBeVisible();
    // The date and time are English and were formatted once, on the server: hydration printed the same text. The
    // rail shows them in full, as its title and the meta line's do.
    expect(server).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s[AP]M UTC$/);
    expect(title).toBe(server);
    await expect(page.locator('.post .pb-post__meta time')).toHaveAttribute('title', server ?? '');
    const time = page.locator('.pb-rail time').first();
    await expect(time).toHaveText(server ?? '');
    await expect(time).toHaveAttribute('title', title ?? '');
    await page.waitForLoadState('networkidle');
    expect(log.hydrationProblems()).toEqual([]);
    await expectAccessible(page);
  });
});

test.describe('a viewer', () => {
  test('without a 16+ declaration gets the gate too, not the content', async ({ page }) => {
    await signedIn(page, seed.undeclared.name);
    const { text } = await html(page, seed.posts.sensitive);
    expect(text).not.toContain(seed.secret);
    expect(text).toContain('16 or older');
  });

  test('with a declaration gets the gate while Hide NSFW is on, shows the post once; votes stick', async ({ page }) => {
    await signedIn(page, seed.viewer.name);
    const gated = await html(page, seed.posts.sensitive);
    expect(gated.status).toBe(200);
    expect(gated.text).not.toContain(seed.secret);
    expect(gated.text).toContain('Hide NSFW is on');
    await gotoHydrated(page, url(seed.posts.sensitive));
    await page.getByRole('button', { name: 'Show once' }).click();
    await page.waitForURL(`**${url(seed.posts.sensitive)}`);
    await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
    await expect(page.locator('.post-content')).toContainText(seed.secret);
    await expect(page.getByRole('button', { name: 'Hide NSFW' })).toBeVisible();
    await expectAccessible(page);

    // Vote on the plain post: the first tap after hydration counts, and the server keeps it.
    await gotoHydrated(page, url(seed.posts.plain));
    const up = page.getByRole('button', { name: 'Upvote' });
    const score = page.getByRole('group', { name: 'Vote on this post' }).locator('.pb-vote__score');
    await expect(score).toHaveText('0');
    // Wait for the server's answer before reloading: a reload would abort a vote still in flight.
    const answered = () => page.waitForResponse((response) => response.url().includes('/_serverFn/'));
    let voted = answered();
    await up.click();
    await voted;
    await expect(score).toHaveText('1');
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
    await expect(score).toHaveText('1');
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    voted = answered();
    await page.getByRole('button', { name: 'Downvote' }).click();
    await voted;
    await expect(score).toHaveText('-1');
    voted = answered();
    await page.getByRole('button', { name: 'Downvote' }).click();
    await voted;
    await expect(score).toHaveText('0');
  });

  test('an optimistic vote stays with its post when a link goes to another post in the same document', async ({ page }) => {
    await signedIn(page, seed.viewer.name);
    await gotoHydrated(page, url(seed.posts.plain));
    const score = page.getByRole('group', { name: 'Vote on this post' }).locator('.pb-vote__score');
    const up = page.getByRole('button', { name: 'Upvote' });
    const answered = () => page.waitForResponse((response) => response.url().includes('/_serverFn/'));
    let voted = answered();
    await up.click();
    await voted;
    await expect(score).toHaveText('1');
    await expect(up).toHaveAttribute('aria-pressed', 'true');

    // The router reuses the page component for the next post: the first post's vote must not show on it.
    await page.evaluate(() => {
      (window as unknown as { __survives: boolean }).__survives = true;
    });
    await openPost(page, seed.posts.deletable);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Deletable post');
    await expect(score).toHaveText('0');
    await expect(up).toHaveAttribute('aria-pressed', 'false');
    // Back to the first post: the server's vote, not a copy of the optimistic one.
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Plain post');
    await expect(score).toHaveText('1');
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => (window as unknown as { __survives?: boolean }).__survives)).toBe(true);

    voted = answered();
    await up.click();
    await voted;
    await expect(score).toHaveText('0');
  });

  test('signed out, the arrows are inert', async ({ page }) => {
    await gotoHydrated(page, url(seed.posts.plain));
    await expect(page.getByRole('button', { name: 'Upvote' })).toBeDisabled();
  });
});

test.describe('the author', () => {
  test('deletes and restores their post from the More menu, after a question; anyone else sees the tombstone meanwhile', async ({
    page,
    browser,
  }) => {
    await signedIn(page, seed.author.name);
    await gotoHydrated(page, url(seed.posts.deletable));
    // Edit and Delete come last in the menu, apart from the rest, with no heading; nothing of theirs under the post.
    await expect(page.locator('.post-own')).toHaveCount(0);
    await more(page).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Save', 'Edit', 'Delete']);
    await expect(page.getByRole('menu').getByRole('separator')).toHaveCount(1);
    await expect(page.getByRole('menu').getByRole('group')).toHaveCount(0);
    // Delete asks first; Cancel deletes nothing and gives focus back to the menu's button.
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    const ask = page.getByRole('dialog', { name: 'Delete your post?' });
    await expect(ask).toContainText('Its comments stay, and you can restore it.');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await expect(ask).toBeHidden();
    await expect(more(page)).toBeFocused();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Deletable post');
    await more(page).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('dialog', { name: 'Delete your post?' }).getByRole('button', { name: 'Delete post' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Deleted by you');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Restore' })).toBeFocused();

    const other = await (await browser.newContext()).newPage();
    expect((await html(other, seed.posts.deletable)).text).not.toContain('Deletable body');
    await other.close();

    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Deletable post');
    await expect(page.locator('.post-text')).toContainText('Deletable body');
  });

  test('Edit in the More menu opens the edit page; someone else has neither Edit nor Delete', async ({ page, browser }) => {
    await signedIn(page, seed.author.name);
    await gotoHydrated(page, url(seed.posts.deletable));
    await more(page).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await page.waitForURL(`/submit?edit=${seed.posts.deletable}`);

    const other = await (await browser.newContext()).newPage();
    await signedIn(other, seed.viewer.name);
    await gotoHydrated(other, url(seed.posts.deletable));
    await more(other).click();
    await expect(other.getByRole('menuitem')).toHaveText(['Save', 'Report', 'Block']);
    await expect(other.getByRole('menu').getByRole('separator')).toHaveCount(1);
    await other.close();
  });

  test('deletes and restores without JavaScript: a plain form post, then the page again', async ({ browser }) => {
    const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
    await page.goto('/auth/sign-in');
    await signIn(page, `@${seed.author.name}`, seed.password);
    await page.waitForURL('/');
    await page.goto(url(seed.posts.deletable));
    // Share's Cross-post, then the menu's Edit and Delete as buttons under the post: Edit a link drawn as one, Delete the form's submit button carrying the intent.
    const fallback = page.locator('.post-menu-fallback');
    await expect(fallback.getByRole('link').or(fallback.getByRole('button'))).toHaveText(['Cross-post', 'Save', 'Edit', 'Delete']);
    await expect(fallback.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', `/submit?edit=${seed.posts.deletable}`);
    await expect(fallback.getByRole('link', { name: 'Edit' })).toHaveAttribute('data-muxui-variant', 'neutral');
    const remove = fallback.getByRole('button', { name: 'Delete' });
    await expect(remove).toHaveAttribute('data-muxui-variant', 'danger-ghost');
    await expect(remove).toHaveAttribute('type', 'submit');
    await expect(remove).toHaveAttribute('name', 'intent');
    await expect(remove).toHaveAttribute('value', 'delete');
    await expect(fallback.locator('form', { has: page.getByRole('button', { name: 'Delete' }) })).toHaveAttribute('method', 'post');
    await remove.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Deleted by you');
    expect(new URL(page.url()).search).toBe('');
    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Deletable post');
    await page.close();
  });

  test('is told, in place, when a delete is refused (the post was deleted elsewhere)', async ({ page }) => {
    await signedIn(page, seed.author.name);
    await gotoHydrated(page, url(seed.posts.deletable));
    expect(await post(page, seed.posts.deletable, { intent: 'delete' })).toEqual({ status: 200, answer: { ok: true } });
    // The page still shows the live post: the next delete is refused with the exact reason, in the question.
    await more(page).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    const ask = page.getByRole('dialog', { name: 'Delete your post?' });
    await ask.getByRole('button', { name: 'Delete post' }).click();
    await expect(ask.getByRole('alert')).toHaveText('This post was already deleted.');
    expect(await post(page, seed.posts.deletable, { intent: 'restore' })).toEqual({ status: 200, answer: { ok: true } });
  });

  test("cannot delete someone else's post", async ({ page }) => {
    await signedIn(page, seed.viewer.name);
    await gotoHydrated(page, url(seed.posts.plain));
    expect(await post(page, seed.posts.plain, { intent: 'delete' })).toEqual({ status: 400, answer: { error: 'post.author_required' } });
  });
});

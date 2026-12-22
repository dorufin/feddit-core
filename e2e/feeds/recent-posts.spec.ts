import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page, type Request } from '@playwright/test';
import { expectAccessible, expectAccessibleOnPhone, landed, signIn, signOut } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Recent posts in the feeds' rail (routes/index/-feed/recent-tile.tsx, shell/recent-posts.ts): the posts this
// browser opened, kept in the browser alone and read fresh from the server, newest first; in the info panel
// too; all that Home's rail holds, so Home has none without them; cleared on sign-out and never shown to another account; absent without scripts. The steps share the
// seeded posts (packages/core/src/testing/seed-recent.ts), so they run in order.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1440, height: 900 } });

type Seed = {
  password: string;
  people: [string, string];
  suffix: string;
  community: string;
  posts: string[];
  comment: string;
  /**
   * Three remote posts, their communities' own names in `names`: 100 characters of words, one word as long, and one
   * that fits the tile's line, but not with the age.
   */
  far: [string, string, string];
  names: [string, string, string];
  handles: [string, string];
  /** The three remote communities' sites; the first is its author's too. */
  hosts: [string, string, string];
  /** The first remote post's author, by a name as long as its community's short one. */
  author: string;
};

const run = (...args: string[]) =>
  execFileSync('node', ['packages/core/src/testing/seed-recent.ts', ...args], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
let seed: Seed;
test.beforeAll(() => {
  seed = JSON.parse(run()) as Seed;
});

const title = (n: number) => `Recent ${seed.suffix} ${n + 1}`;
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('pb-recent-posts'));
const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Sidebar' });
const rail = (page: Page) => page.getByRole('complementary', { name: 'About this feed' });
const tileIn = (scope: ReturnType<Page['getByRole']>) => scope.getByRole('region', { name: 'Recent posts' });
/** The tile's rows; each opens its post through its one link, named by the title. */
const rows = (scope: ReturnType<Page['getByRole']>) => tileIn(scope).getByRole('listitem');

/** Opens post `n` and waits until the page has recorded it. */
async function open(page: Page, n: number) {
  await gotoHydrated(page, `/post/${seed.posts[n]}`);
  await expect.poll(async () => (await stored(page)) ?? '').toContain(seed.posts[n]!);
}

/** The tile's reads from now on: requests that carry one of the seeded posts' ids in their body. */
function reads(page: Page): Request[] {
  const seen: Request[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/_serverFn/') && seed.posts.some((id) => (request.postData() ?? '').includes(id)))
      seen.push(request);
  });
  return seen;
}

async function signedIn(page: Page, name: string) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, seed.password);
  await landed(page, '/');
}

/** Where the posts' column stands, and the frame's grid under it. */
const column = (page: Page) =>
  page.evaluate(() => {
    const { left, width } = document.querySelector('#pb-main > main')!.getBoundingClientRect();
    return { left, width, sideways: document.documentElement.scrollWidth - innerWidth };
  });

test('without recent posts Home has no aside and no info button, from the server on; the posts stay where they are when it comes and goes', async ({
  page,
  request,
}) => {
  expect(await (await request.get('/')).text()).not.toMatch(/pb-rail\b(?!-)|About this feed/);
  const info = page.getByRole('button', { name: 'About this feed', exact: true });
  const widths = [1440, 1289, 1000, 390];
  const alone = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await gotoHydrated(page, '/');
    await expect(rail(page), `${width}`).toHaveCount(0);
    await expect(info, `${width}`).toHaveCount(0);
    alone.push(await column(page));
  }
  await open(page, 0);
  for (const [index, width] of widths.entries()) {
    await page.setViewportSize({ width, height: 900 });
    await gotoHydrated(page, '/');
    await expect(page.locator('#pb-main > .pb-rail')).toHaveCount(1);
    await expect(page.locator('#pb-main > .pb-rail').getByRole('heading', { includeHidden: true })).toHaveText(['Recent posts']);
    await expect(rail(page), `${width}`).toBeVisible({ visible: width >= 1289 });
    expect(await column(page), `${width}`).toEqual(alone[index]);
    // The other feeds keep their aside, and stand in the same place.
    await gotoHydrated(page, '/local');
    expect(await column(page), `/local at ${width}`).toEqual(alone[index]);
  }
  await page.evaluate(() => localStorage.clear());
});

test('posts opened show newest first on every feed, with fresh counts; a feed link only hovered records nothing', async ({ page }) => {
  const seen = reads(page);
  await gotoHydrated(page, '/local');
  await expect(rail(page).getByRole('heading', { name: 'Local' })).toBeVisible();
  await expect(tileIn(rail(page))).toHaveCount(0);
  // The community's own page lists the seeded posts whatever other specs add to Home meanwhile.
  await gotoHydrated(page, `/c/${seed.community}`);

  // The router fetches a hovered post's page ahead; that is not opening it.
  // A hover just after a scroll fetches nothing (shell/client-links.ts), so the link is brought into view first.
  const link = page.getByRole('main').getByRole('link', { name: title(0), exact: true });
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const fetched = page.waitForResponse((response) => new URL(response.url()).pathname.startsWith('/_serverFn/'));
  await link.hover();
  await fetched;
  expect(await stored(page)).toBeNull();
  expect(seen).toEqual([]);

  await open(page, 0);
  await open(page, 1);
  // Kept under other specs' top posts, so their Top order stays theirs.
  run('score', seed.posts[0]!, '77');
  seen.length = 0;
  for (const path of ['/', '/local']) {
    await gotoHydrated(page, path);
    await expect(rows(rail(page))).toHaveText([title(1), title(0)].map((name) => new RegExp(name)));
    await expect(rows(rail(page)).nth(1)).toContainText('77 points');
    await expect(rows(rail(page)).nth(1)).toContainText('2 comments');
    await expect(rows(rail(page)).nth(0).getByRole('link')).toHaveAccessibleName(title(1));
  }
  // One read per feed page, sent in a body: no post id in any address.
  expect(seen).toHaveLength(2);
  for (const request of seen) {
    expect(request.method()).toBe('POST');
    for (const id of seed.posts) expect(request.url()).not.toContain(id);
  }
});

test('every post opened lately has a row, newest first, with no control to show or fold them', async ({ page }) => {
  for (let n = 0; n < 7; n += 1) await open(page, n);
  await gotoHydrated(page, '/');
  const tile = tileIn(rail(page));
  await expect(rows(rail(page))).toHaveCount(7);
  await expect(rows(rail(page)).first().getByRole('link')).toHaveAccessibleName(title(6));
  await expect(tile.getByRole('button')).toHaveText(['Clear']);
  await expectAccessible(page);

  // Opened from the tile and back, all in the page: the post comes first, its score as it is now.
  await rows(rail(page))
    .filter({ hasText: title(2) })
    .click();
  await page.waitForURL(`**/post/${seed.posts[2]}`);
  await expect.poll(async () => JSON.parse((await stored(page)) ?? '{}').posts?.[0]?.id).toBe(seed.posts[2]);
  run('score', seed.posts[2]!, '66');
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/' && url.search === '');
  await expect(rows(rail(page)).first().getByRole('link')).toHaveAccessibleName(title(2));
  await expect(rows(rail(page)).first()).toContainText('66 points');
});

test('the tile’s read leaves the feed kept: a post opened from it and Back draws the feed with no request', async ({ page }) => {
  await open(page, 0);
  const tileReads = reads(page);
  // Home reached in the page: a feed drawn by the first document is not one the router keeps (reads.ts keptHolds).
  await gotoHydrated(page, '/local');
  // Its own read done first: one still on its way when Home's tile mounts is not asked again (recent-rows.ts).
  await expect(rows(rail(page))).toHaveCount(1);
  expect(tileReads).toHaveLength(1);
  await sidebar(page).getByRole('link', { name: 'Home', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(rows(rail(page))).toHaveCount(1);
  await expect.poll(() => tileReads.length).toBe(2);
  // Every other data request from here: the post page's, and none for the feed on the way back.
  const others: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/_serverFn/') && !tileReads.includes(request)) others.push(request.url());
  });
  await rows(rail(page))
    .getByRole('link', { name: title(0) })
    .click();
  await page.waitForURL(`**/post/${seed.posts[0]}`);
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: title(0) })).toBeVisible();
  others.length = 0;
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/' && url.search === '');
  await expect(page.getByRole('main').getByRole('article').first()).toBeVisible();
  await expect(page.locator('#pb-main main[aria-busy="true"]')).toHaveCount(0);
  await expect.poll(() => tileReads.length).toBe(3);
  await page.waitForTimeout(500);
  expect(others).toEqual([]);
});

test('a comment’s own page records its post too', async ({ page }) => {
  await gotoHydrated(page, `/post/${seed.posts[0]}/comments/${seed.comment}`);
  await expect.poll(async () => (await stored(page)) ?? '').toContain(seed.posts[0]!);
  await gotoHydrated(page, '/');
  await expect(rows(rail(page))).toHaveText([new RegExp(title(0))]);
});

test('the info panel shows the same tile without asking again, and its Clear empties it there and in the rail, keeping focus', async ({
  page,
}) => {
  await open(page, 0);
  await open(page, 2);
  await page.setViewportSize({ width: 1000, height: 800 });
  const seen = reads(page);
  await gotoHydrated(page, '/local');
  await expect.poll(() => seen.length).toBe(1);
  await page.getByRole('button', { name: 'About this feed', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'About this feed', exact: true });
  await expect(rows(panel)).toHaveText([new RegExp(title(2)), new RegExp(title(0))]);
  expect(seen).toHaveLength(1);
  await tileIn(panel).getByRole('button', { name: 'Clear' }).focus();
  await page.keyboard.press('Enter');
  await expect(tileIn(panel)).toHaveCount(0);
  expect(await stored(page)).toBeNull();
  // Focus stays in the panel, on the control before the tile, and Escape still gives it back to the info button.
  await expect(panel.getByRole('link', { name: 'Browse communities' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'About this feed', exact: true })).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(rail(page).getByRole('heading', { name: 'Local' })).toBeVisible();
  await expect(tileIn(rail(page))).toHaveCount(0);

  // In the rail, Clear hands focus to the feed tile's Browse communities.
  await open(page, 3);
  await gotoHydrated(page, '/local');
  await tileIn(rail(page)).getByRole('button', { name: 'Clear' }).focus();
  await page.keyboard.press('Enter');
  await expect(tileIn(rail(page))).toHaveCount(0);
  await expect(rail(page).getByRole('link', { name: 'Browse communities' })).toBeFocused();
});

test('on Home, Clear takes the aside with it, or the info button and what it opened, and focus goes to the page’s title', async ({
  page,
}) => {
  const title = page.getByRole('main').getByRole('heading', { level: 1, name: 'Home' });
  const info = page.getByRole('button', { name: 'About this feed', exact: true });
  for (const width of [1440, 1000, 600]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 0);
    await gotoHydrated(page, '/');
    if (width < 1289) await info.click();
    const holder = width < 1289 ? page.getByRole('dialog', { name: 'About this feed', exact: true }) : rail(page);
    await expect(holder.getByRole('region')).toHaveCount(1);
    await tileIn(holder).getByRole('button', { name: 'Clear' }).focus();
    await page.keyboard.press('Enter');
    await expect(holder, `${width}`).toHaveCount(0);
    await expect(page.locator('.pb-rail, .pb-rail-info'), `${width}`).toHaveCount(0);
    await expect(title, `${width}`).toBeFocused();
    await expect(title, `${width}`).toBeInViewport();
    // It stays there: what closed gives focus back to nothing.
    await page.waitForTimeout(300);
    await expect(title, `${width}`).toBeFocused();
    expect(await stored(page)).toBeNull();
    // Last at a phone's width, where the bottom bar can cover half of a row's buttons.
    await (width < 860 ? expectAccessibleOnPhone(page) : expectAccessible(page));
  }
});

test('signing out clears the list, and another account in the same browser never sees one', async ({ page }) => {
  const [first, second] = seed.people;
  await signedIn(page, first);
  await open(page, 3);
  await gotoHydrated(page, '/');
  await expect(rows(rail(page))).toHaveText([new RegExp(title(3))]);
  const firsts = await stored(page);

  await signOut(page);
  await landed(page, '/');
  await expect.poll(() => stored(page)).toBeNull();
  await expect(tileIn(rail(page))).toHaveCount(0);

  // A list left behind by the first account (a sign-out in a tab that did not load again) is not the second's.
  await signedIn(page, second);
  await page.evaluate((list) => localStorage.setItem('pb-recent-posts', list!), firsts);
  await gotoHydrated(page, '/local');
  await expect(rail(page).getByRole('heading', { name: 'Local' })).toBeVisible();
  await expect(tileIn(rail(page))).toHaveCount(0);
  await expect.poll(() => stored(page)).toBeNull();
});

test('a post removed since it was opened drops out of the tile and of the list', async ({ page }) => {
  await open(page, 4);
  await open(page, 5);
  await open(page, 6);
  run('remove', seed.posts[5]!);
  await gotoHydrated(page, '/');
  await expect(rows(rail(page))).toHaveText([new RegExp(title(6)), new RegExp(title(4))]);
  await expect.poll(async () => (await stored(page)) ?? '').not.toContain(seed.posts[5]!);
  expect(await stored(page)).toContain(seed.posts[4]!);
});

/** Where a tile row's meta line draws its parts: each part's line boxes, and whether it is cut. */
const metaLayout = (row: ReturnType<Page['getByRole']>) =>
  row.evaluate((item) => {
    const meta = item.querySelector('.pb-recent__meta')!;
    // The row's text edge, where the title starts: the line itself starts a clipped dot's width before it (post-row.css).
    const left = item.querySelector('.pb-recent__title')!.getBoundingClientRect().left;
    const right = meta.getBoundingClientRect().right;
    const part = (selector: string) => {
      const element = meta.querySelector(selector)!;
      const range = document.createRange();
      range.selectNodeContents(element);
      const lines = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));
      const rect = element.getBoundingClientRect();
      return {
        // The middle of its box, to the nearest 2px: the line's items are centred on it.
        middle: Math.round((rect.top + rect.height / 2) / 2) * 2,
        lines: lines.size,
        cut: element.scrollWidth > element.clientWidth + 1,
        inside: rect.left >= left - 0.5 && rect.right <= right + 0.5,
        text: element.textContent,
      };
    };
    return {
      name: part('.pb-name__own'),
      host: meta.querySelector('.pb-name__host') && part('.pb-name__host'),
      when: part('time > span'),
      /** How far the age starts from the row's text edge. */
      indent: meta.querySelector('time')!.getBoundingClientRect().left - left,
    };
  });

test('a long community name wraps inside the tile, in words or in one, its site and its age after it, and its address is the row’s tooltip', async ({
  page,
}) => {
  await open(page, 0);
  for (const n of [0, 1, 2] as const) {
    await gotoHydrated(page, `/post/${seed.far[n]}`);
    await expect.poll(async () => (await stored(page)) ?? '').toContain(seed.far[n]);
  }
  await gotoHydrated(page, '/');
  const row = (name: string) => rows(rail(page)).filter({ hasText: name });

  // A short name keeps its age on its line; this community has no name of its own, so its short one stands.
  const short = await metaLayout(row(title(0)));
  expect(short.name.text).toBe(seed.community);
  expect(short.host).toBeNull();
  expect(Math.abs(short.when.middle - short.name.middle)).toBeLessThanOrEqual(2);

  // A name that fills its line stays whole on it, its site whole on the next; the age goes to the one after, from the
  // tile's left edge.
  const whole = await metaLayout(row(`${seed.suffix} near`));
  expect(whole.name).toMatchObject({ text: seed.names[2], lines: 1, inside: true });
  expect(whole.when).toMatchObject({ lines: 1, inside: true });
  expect(whole.host).toMatchObject({ text: `(${seed.hosts[2]})`, lines: 1, cut: false, inside: true });
  expect(whole.host!.middle).toBeGreaterThan(whole.name.middle);
  expect(whole.when.middle).toBeGreaterThan(whole.host!.middle);
  expect(whole.indent).toBeCloseTo(0, 0);

  // As long as a name can be: it takes the lines it needs, none of it cut, and its site and the age follow it.
  for (const [n, post] of [`${seed.suffix} 8`, `${seed.suffix} 9`].entries()) {
    const long = await metaLayout(row(post));
    expect(long.name).toMatchObject({ text: seed.names[n], cut: false, inside: true });
    expect(long.name.lines).toBeGreaterThan(1);
    expect(long.when).toMatchObject({ lines: 1, inside: true });
    expect(long.host).toMatchObject({ text: `(${seed.hosts[n]})`, cut: false, inside: true });
    expect(long.host!.middle).toBeGreaterThan(long.name.middle);
    expect(long.when.middle).toBeGreaterThan(long.host!.middle);
    expect(long.indent).toBeCloseTo(0, 0);
  }

  // The address on a hover anywhere on the row; the name and site in the link's description.
  const link = row(`${seed.suffix} 9`).getByRole('link');
  await expect(link).toHaveAttribute('title', `!${seed.handles[1]}`);
  await expect(link).toHaveAccessibleName(title(8));
  await expect(link).toHaveAccessibleDescription(new RegExp(`^${seed.names[1]} \\(${seed.hosts[1]}\\) `));
  await expectAccessible(page);
});

test('a long name in a post’s byline breaks before its site on a phone, the site whole on the next line; a community’s rows start at its edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoHydrated(page, `/post/${seed.far[0]}`);
  const author = page.locator('.post .pb-post__by .pb-name');
  await expect(author).toHaveText(`${seed.author} (${seed.hosts[0]})`);
  const drawn = await author.evaluate((element) => {
    const lines = (selector: string) => {
      const range = document.createRange();
      range.selectNodeContents(element.querySelector(selector)!);
      return [...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top));
    };
    const [name, host] = [lines('.pb-name__own'), lines('.pb-name__host')];
    return { nameLines: new Set(name).size, hostLines: new Set(host).size, hostBelow: Math.min(...host) > Math.max(...name) };
  });
  expect(drawn).toEqual({ nameLines: 1, hostLines: 1, hostBelow: true });
  await gotoHydrated(page, `/c/${seed.handles[0]}`);
  // The meta line starts where the title does, here too: this page's styles reset the margin of every Text.
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const starts = await page
      .getByRole('main')
      .locator('article')
      .first()
      .evaluate((row) => ['.muxui-avatar', '.pb-post__title'].map((part) => row.querySelector(part)!.getBoundingClientRect().left));
    expect(starts[0], `at ${width}`).toBeCloseTo(starts[1]!, 0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('there is no tile', async ({ page }) => {
    await page.goto('/local');
    await expect(rail(page).getByRole('heading', { name: 'Local' })).toBeVisible();
    await expect(page.getByText('Recent posts')).toHaveCount(0);
    await page.goto('/');
    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
    await expect(rail(page)).toHaveCount(0);
  });
});

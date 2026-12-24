import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Shared by the composer specs: the seed (e2e/composer/seed.ts) and signed-in pages. The specs
// need the lane database for the seed, so against a remote BASE_URL they skip.

const root = join(import.meta.dirname, '../..');

export type Seed = {
  password: string;
  people: { poster: string; unverified: string; moderator: string; banned: string; young: string };
  communities: Record<
    'open' | 'staff' | 'closed' | 'remote' | 'adult' | 'gated' | 'gone' | 'remoteStaff' | 'long' | 'farAway' | 'named',
    { id: string; handle: string }
  >;
};

export const seed = (): Seed => JSON.parse(execFileSync('node', ['e2e/composer/seed.ts'], { cwd: root, encoding: 'utf8' })) as Seed;

/** Flips the uploads.enabled switch on the lane database (and makes sure the bucket exists). */
export const setUploads = (on: boolean) => execFileSync('node', ['e2e/composer/seed.ts', 'uploads', on ? 'on' : 'off'], { cwd: root });

/** A signed-in browser context for `name`, from one sign-in (the session is kept as storage state). */
export async function signedIn(browser: Browser, baseURL: string, name: string, password: string): Promise<BrowserContext> {
  const first = await browser.newContext({ baseURL });
  const page = await first.newPage();
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, password);
  await landed(page, '/');
  const state = await first.storageState();
  await first.close();
  return browser.newContext({ baseURL, storageState: state });
}

/** The same session in a fresh context with an empty cache, for what must be measured cold. */
export const coldContext = async (browser: Browser, baseURL: string, context: BrowserContext) =>
  browser.newContext({ baseURL, storageState: await context.storageState() });

/** `text` as a pattern that matches it literally. */
const literally = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Create post opened in a community, as the community page's New post link opens it. The picker lists only the
 * first 200 local communities by name, and a database other specs have seeded holds more; the one asked for here
 * stays listed and chosen wherever it sorts (packages/web/src/routes/submit/-picker.ts).
 */
export const composeIn = (handle: string) => `/submit?${new URLSearchParams({ community: handle })}`;

/** The form's own parts. */
export const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
export const text = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });
export const post = (page: Page) => page.getByRole('button', { name: 'Post', exact: true });
export const about = (page: Page) => page.getByRole('complementary', { name: 'About this community' });
export const published = /\/post\/[0-9a-f-]{36}$/;

/** The community the post goes to: one pill, named by it once it is chosen. */
export const pill = (page: Page) => page.getByRole('button', { name: /^(Choose community|Community: )/ });
const chooser = (page: Page) => page.getByRole('dialog', { name: 'Choose community' });

/** Opens the list of communities, with its pictures and descriptions there. */
export async function openChooser(page: Page): Promise<Locator> {
  await pill(page).click();
  await expect(chooser(page).getByRole('searchbox', { name: 'Search communities' })).toBeFocused();
  return chooser(page);
}

/** A community's row in the open list, by its handle. */
export const community = (page: Page, handle: string) =>
  page
    .getByRole('listbox', { name: 'Communities' })
    .getByRole('option')
    .filter({ has: page.getByText(new RegExp(`^!${literally(handle.split('@')[0]!)}$`)) });

/** Chooses the community: from the list as a person does, or, without scripts, in the plain select. */
export async function choose(page: Page, handle: string) {
  const select = page.getByRole('combobox', { name: 'Community' });
  await expect(pill(page).or(select).filter({ visible: true })).toHaveCount(1);
  if (await select.isVisible()) {
    const option = select.locator('option').filter({ hasText: `(!${handle})` });
    return void (await select.selectOption(await option.getAttribute('value')));
  }
  await openChooser(page);
  await page.keyboard.type(`!${handle}`);
  await community(page, handle).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(about(page).or(page.locator('.cmp__info')).filter({ visible: true }).first()).toBeVisible();
}

/** Pastes `words` where the focus is, as the browser hands a paste to a page; whether the page took it as something else than text. */
export const paste = (page: Page, words: string) =>
  page.evaluate((words) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', words);
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event.defaultPrevented;
  }, words);

/**
 * Answers the page's question about `url` with a title and a picture: the lane's server reaches no page to read them
 * from. `after` holds the answer back. Returns how often it was asked.
 */
export async function answerCard(page: Page, url: string, card: { title: string | null; picture: string | null }, after?: Promise<void>) {
  const asked = { times: 0 };
  // The value as the server functions write one (seroval): 1 a string, 2 null.
  const value = (part: string | null) => JSON.stringify(part === null ? { t: 2, s: 0 } : { t: 1, s: part });
  await page.route(
    (address) => address.pathname.startsWith('/_serverFn/'),
    async (route) => {
      const words = JSON.stringify(url).slice(1, -1);
      if (!route.request().postData()?.includes(`"${words}"`)) return route.fallback();
      const real = await route.fetch();
      const answer = await real.text();
      // Another question about the same address (which communities have it already) keeps its own answer.
      if (!answer.includes('"k":["title","picture"]')) return route.fulfill({ response: real, body: answer }).catch(() => undefined);
      asked.times++;
      await after;
      const body = answer.replace(/("k":\["title","picture"\],"v":)\[.*?\](?=\},)/, `$1[${value(card.title)},${value(card.picture)}]`);
      await route.fulfill({ response: real, body }).catch(() => undefined);
    },
  );
  return asked;
}

/** The person's drafts in this browser, as {title or address: community name}. */
export const drafts = (page: Page) =>
  page.evaluate(() => {
    const own = `feddit-core.draft:${localStorage.getItem('pb-viewer')}:draft-`;
    return Object.keys(localStorage)
      .filter((name) => name.startsWith(own))
      .map((name) => {
        const { title, url, community } = JSON.parse(localStorage.getItem(name)!) as {
          title: string;
          url: string;
          community: { name: string } | null;
        };
        return `${title || url} / ${community?.name ?? 'none'}`;
      })
      .toSorted();
  });

/** The same session in a browser that has stored nothing yet: no draft another test left behind. */
export async function freshBrowser(browser: Browser, baseURL: string, context: BrowserContext) {
  const { cookies } = await context.storageState();
  return browser.newContext({ baseURL, storageState: { cookies, origins: [] } });
}

/** The label around a radio. Mux UI draws its own radio and hides the native one, so a click goes to the label, as a person's does. */
export const radioLabel = (radio: Locator) => radio.locator('xpath=ancestor::label[1]');

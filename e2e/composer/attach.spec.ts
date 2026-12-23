import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { expectAccessible } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { answerCard, composeIn, paste, post, published, seed, type Seed, signedIn, text, title } from './support.ts';

// A link beside the words: pasting one whole address anywhere on the page, or the Link button, makes the card its post
// will show, with the page's title and picture when the server finds them. A picture is uploads.serial.spec.ts's.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let world: Seed;
let poster: BrowserContext;
test.beforeAll(async ({ browser, baseURL }) => {
  world = seed();
  poster = await signedIn(browser, baseURL!, world.people.poster, world.password);
});
test.afterAll(() => poster.close());

const url = 'https://example.test/2026/tide-clock';
const card = (page: Page) => page.locator('.post-link');
const remove = (page: Page) => page.getByRole('button', { name: 'Remove the link' });
/** A picture the page can load: any of this instance's own. */
const picture = '/brand-mark-that-is-not-there.png';

async function start() {
  const page = await poster.newPage();
  await gotoHydrated(page, composeIn(world.communities.open.handle));
  return page;
}

test('an address pasted into the title, the text or the page becomes the card, and one among words stays text', async () => {
  const page = await start();
  const places = {
    title: () => title(page).focus(),
    text: () => text(page).focus(),
    page: () => page.locator('body').evaluate((body) => (document.activeElement as HTMLElement | null)?.blur() ?? body),
  };
  for (const [place, focus] of Object.entries(places)) {
    await focus();
    expect(await paste(page, ` ${url}/${place}\n`), place).toBe(true);
    await expect(card(page), place).toContainText(`example.test/2026/tide-clock/${place}`);
    await expect(title(page)).toHaveValue('');
    await remove(page).click();
    await expect(card(page)).toHaveCount(0);
  }
  await text(page).focus();
  expect(await paste(page, `Read ${url} first`)).toBe(false);
  expect(await paste(page, 'example.test/no-scheme')).toBe(false);
  await expect(card(page)).toHaveCount(0);
  await page.close();
});

test('taken off, the same address pasted again stays text, and the Link button still attaches it, asking the server once', async () => {
  const page = await start();
  const asked = await answerCard(page, url, { title: null, picture: null });
  await text(page).focus();
  await paste(page, url);
  await expect(card(page)).toBeVisible();
  // One link: another address is text now, and neither button attaches a second.
  await text(page).focus();
  expect(await paste(page, `${url}/other`)).toBe(false);
  const link = page.getByRole('button', { name: 'Link', exact: true });
  await expect(link).toBeDisabled();
  await remove(page).click();
  await expect(link).toBeFocused();
  await text(page).focus();
  expect(await paste(page, url)).toBe(false);
  await expect(card(page)).toHaveCount(0);

  await link.click();
  const field = page.getByRole('textbox', { name: 'Link' });
  await expect(field).toBeFocused();
  await field.fill('not a link');
  await field.press('Enter');
  await expect(field).toHaveAccessibleDescription('Enter a full web address that starts with http:// or https://.');
  await expect(page).toHaveURL(/\/submit/);
  await field.fill(url);
  await field.press('Enter');
  await expect(card(page)).toBeVisible();
  await expect.poll(() => asked.times).toBe(1);
  await page.close();
});

test('an empty title takes the page’s, to be changed or taken off with the link; one already begun stays', async () => {
  const page = await start();
  await answerCard(page, url, { title: 'Saltmere keeps its tide clock fast', picture });
  await answerCard(page, `${url}/b`, { title: 'Another page', picture: null });
  await page.keyboard.press('Tab');
  await paste(page, url);
  await expect(title(page)).toHaveValue('Saltmere keeps its tide clock fast');
  await expect(card(page).locator('img')).toHaveAttribute('src', picture);
  await expectAccessible(page);
  await remove(page).click();
  await expect(title(page)).toHaveValue('');
  await title(page).fill('My own words');
  await paste(page, `${url}/b`);
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(500);
  await expect(title(page)).toHaveValue('My own words');
  await page.close();
});

test('a slow answer lands on nothing but its own link, nor over a title begun while it was on its way', async () => {
  const page = await start();
  let release!: () => void;
  const later = new Promise<void>((resolve) => (release = resolve));
  await answerCard(page, url, { title: 'Too late', picture }, later);
  await answerCard(page, `${url}/second`, { title: 'Also late', picture: null }, later);
  await title(page).focus();
  await paste(page, url);
  await expect(card(page)).toContainText('example.test');
  await remove(page).click();
  await title(page).focus();
  await paste(page, `${url}/second`);
  await title(page).fill('Mine');
  release();
  await expect(page.locator('.cmp__attached')).toHaveAttribute('aria-busy', 'false');
  await expect(title(page)).toHaveValue('Mine');
  await expect(card(page).locator('img')).toHaveCount(0);
  await page.close();
});

test('with nothing known of the page the card is its address, and the post goes out with its link, its text and a typed title', async () => {
  const page = await start();
  await text(page).fill('Why it matters');
  await text(page).focus();
  await paste(page, url);
  await expect(page.locator('.cmp__attached')).toHaveAttribute('aria-busy', 'false');
  // A link may leave its title to the page; this one gives none.
  await expect(title(page)).toHaveAttribute('placeholder', 'Title (optional)');
  await post(page).click();
  await expect(title(page)).toHaveAccessibleDescription('Add a title.');
  await title(page).fill('A link with words');
  await post(page).click();
  await page.waitForURL(published);
  await expect(page.getByRole('link', { name: 'example.test' })).toHaveAttribute('href', url);
  await expect(page.locator('.post-text')).toHaveText('Why it matters');
  await page.close();
});

test('an address still standing in the Link field is the post’s link', async () => {
  const page = await start();
  await title(page).fill('Typed, never entered');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.keyboard.type(`${url}/typed`);
  await post(page).click();
  await page.waitForURL(published);
  await expect(page.getByRole('link', { name: 'example.test' })).toHaveAttribute('href', `${url}/typed`);
  await page.close();
});

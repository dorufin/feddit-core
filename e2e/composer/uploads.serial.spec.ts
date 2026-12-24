import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { expectAccessible } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { composeIn, drafts, openChooser, post, published, seed, type Seed, setUploads, signedIn, text, title } from './support.ts';

// A picture: the Image button is off, with its reason, while uploads.enabled is off (the default until
// scanning is live), and behind the switch a picture is chosen, pasted or dropped, and posted with words. The spec
// flips the switch on the lane database and puts it back; it is the only composer spec that does, so the others
// never attach a picture.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

/** A 1x1 PNG, built here so the test carries no binary file. */
function png(): Buffer {
  const chunk = (name: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(name), data]);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0, 255]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Pastes or drops a PNG named `name` on the page, as from another app; `words` come with it as text. */
const bring = (page: Page, how: 'paste' | 'drop', name: string, words = '') =>
  page.evaluate(
    ([how, name, bytes, words]) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(bytes!), (char) => char.charCodeAt(0))], name!, { type: 'image/png' }));
      if (words) data.setData('text/plain', words);
      const on = document.activeElement ?? document.body;
      if (how === 'paste')
        return void on.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      for (const type of ['dragenter', 'dragover', 'drop'])
        document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
    },
    [how, name, png().toString('base64'), words],
  );

/** Chooses a file by the Image button. */
async function pick(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await (await chooser).setFiles(file);
}

const pixel = { name: 'pixel.png', mimeType: 'image/png', buffer: png() };
const picture = (page: Page) => page.locator('.cmp__picture img');
const alt = (page: Page) => page.getByRole('textbox', { name: 'Alt text' });
const remove = (page: Page) => page.getByRole('button', { name: 'Remove the picture' });

/** Create post in the open community, with uploads on. */
async function start() {
  setUploads(true);
  const page = await poster.newPage();
  await gotoHydrated(page, composeIn(world.communities.open.handle));
  return page;
}

let world: Seed;
let poster: BrowserContext;

test.beforeAll(async ({ browser, baseURL }) => {
  setUploads(false);
  world = seed();
  poster = await signedIn(browser, baseURL!, world.people.poster, world.password);
});
test.afterAll(async () => {
  setUploads(false);
  await poster.close();
});

test('while uploads are off the Image button is, the page says why, and the server refuses a file', async () => {
  const page = await poster.newPage();
  await gotoHydrated(page, composeIn(world.communities.open.handle));
  await expect(page.getByRole('button', { name: 'Image', exact: true })).toBeDisabled();
  await expect(page.getByText('Images are off on this site for now.')).toBeVisible();
  await bring(page, 'paste', 'pasted.png');
  await expect(picture(page)).toHaveCount(0);
  const answer = await page.evaluate(
    async ([id, bytes]) => {
      const form = new FormData();
      form.set('community', id!);
      form.set('type', 'image');
      form.set('title', 'Sneaking an image in');
      form.set('image', new Blob([Uint8Array.from(atob(bytes!), (char) => char.charCodeAt(0))], { type: 'image/png' }), 'a.png');
      const response = await fetch('/submit', { method: 'POST', body: form, headers: { accept: 'application/json' } });
      return { status: response.status, body: (await response.json()) as unknown };
    },
    [world.communities.open.id, png().toString('base64')],
  );
  // Uploads off is its own code; site.disabled means posting is paused.
  expect(answer).toEqual({ status: 400, body: { error: 'upload.disabled' } });
  await page.close();
});

test('with uploads on a picture is chosen, refused by its reason or posted, with its alt text and the words beside it', async () => {
  const page = await start();
  await title(page).fill('An uploaded image');
  await text(page).fill('And what it is of');
  await pick(page, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
  await expect(page.getByRole('alert')).toHaveText('Only JPEG, PNG, WebP and GIF images can be uploaded.');

  await pick(page, { ...pixel, buffer: Buffer.alloc(11 * 1024 * 1024, 1) });
  await expect(page.getByRole('alert')).toHaveCount(0);
  // One thing beside the words: neither button takes a second.
  for (const name of ['Link', 'Image']) await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
  await alt(page).fill('A single red pixel');
  await post(page).click();
  await expect(page.getByRole('alert')).toContainText('That image is too large.');

  await remove(page).click();
  await pick(page, pixel);
  await expect(alt(page)).toHaveValue('');
  await alt(page).fill('A single red pixel');
  await expectAccessible(page);
  await post(page).click();
  await page.waitForURL(published);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('An uploaded image');
  // The post links the stored image on this instance; nothing serves it until the scanning lane lands.
  await expect(page.locator('.post-image img')).toHaveAttribute('src', /\/media\/[0-9a-f-]{36}$/);
  await expect(page.locator('.post-text')).toHaveText('And what it is of');

  // The edit shows it, and changes the title and the words beside it.
  await gotoHydrated(page, `/submit?edit=${page.url().split('/').at(-1)}`);
  await expect(picture(page)).toBeAttached();
  await expect(remove(page).or(alt(page))).toHaveCount(0);
  await expect(text(page)).toHaveValue('And what it is of');
  await text(page).fill('Said another way');
  await title(page).fill('An image, renamed');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(published);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('An image, renamed');
  await expect(page.locator('.post-text')).toHaveText('Said another way');
  await expect(page.locator('.post-image img')).toHaveAttribute('alt', 'A single red pixel');
  await expect(page.locator('.post-image img')).toHaveAttribute('src', /\/media\/[0-9a-f-]{36}$/);
  await page.close();
});

test('a picture pasted or dropped anywhere is attached, another takes its place, and one that comes with text is text', async () => {
  const page = await start();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await text(page).focus();
  await bring(page, 'paste', 'cells.png', '1\t2');
  await expect(picture(page)).toHaveCount(0);
  await bring(page, 'paste', 'pasted.png');
  await expect(picture(page)).toBeVisible();
  const first = await picture(page).getAttribute('src');
  await remove(page).click();
  await expect(picture(page)).toHaveCount(0);
  await bring(page, 'drop', 'dropped.png');
  await expect(picture(page)).toBeVisible();
  const second = await picture(page).getAttribute('src');
  await alt(page).fill('Of the one it takes the place of');
  await bring(page, 'drop', 'another.png');
  await expect(picture(page)).not.toHaveAttribute('src', second!);
  expect(second).not.toBe(first);
  await expect(alt(page)).toHaveValue('');
  await alt(page).fill('Kept while the title changes');
  await title(page).fill('A dropped image');
  // Playwright does not show a body that holds a file: what the page hands the browser to send.
  await page.evaluate(() => {
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData) sessionStorage.setItem('sent', JSON.stringify([(body.get('image') as File).name, body.get('alt')]));
      return send.call(this, body);
    };
  });
  await post(page).click();
  await page.waitForURL(published);
  await expect(page.locator('.post-image img')).toHaveAttribute('src', /\/media\/[0-9a-f-]{36}$/);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('sent')!) as unknown)).toEqual([
    'another.png',
    'Kept while the title changes',
  ]);
  expect(errors).toEqual([]);
  await page.close();
});

test('leaving with a picture says that a draft goes without it', async () => {
  const page = await start();
  await pick(page, pixel);
  // With nothing written there is nothing to keep, and no draft is offered or claimed.
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await page.getByRole('button', { name: 'Discard' }).click();
  const lost = page.getByRole('alertdialog', { name: 'Leave without saving?' });
  await expect(lost).toContainText('A draft cannot keep a picture');
  await lost.getByRole('button', { name: 'Keep writing' }).click();
  await title(page).fill('Words with it');
  await openChooser(page);
  await page.getByRole('option', { name: 'Browse all communities' }).click();
  const asked = page.getByRole('alertdialog', { name: 'Save this as a draft?' });
  await expect(asked).toContainText('It is kept in this browser, without the picture.');
  await asked.getByRole('button', { name: 'Keep writing' }).click();
  await expect(picture(page)).toBeVisible();
  await expect(page).toHaveURL(/\/submit\?community=[^&]+$/);
  await title(page).fill('');
  // A link asks as Close does: only a picture, and no draft for it.
  const local = page.getByRole('navigation').getByRole('link', { name: 'Local', exact: true }).first();
  await local.click();
  await expect(lost).toContainText('A draft cannot keep a picture');
  await lost.getByRole('button', { name: 'Keep writing' }).click();
  await expect(picture(page)).toBeVisible();
  await local.click();
  await lost.getByRole('button', { name: 'Discard' }).click();
  await expect(title(page)).toHaveCount(0);
  await expect(page.getByText(/Draft saved/)).toHaveCount(0);
  expect(await drafts(page)).toEqual([]);
  await page.close();
});

test('alt text over 1,000 characters is told beside the field, and the server refuses it by its code', async ({ browser, baseURL }) => {
  const message = 'The alt text can have up to 1,000 characters.';
  const page = await start();
  await title(page).fill('A long description');
  await pick(page, pixel);
  await alt(page).fill('a'.repeat(1_001));
  // Shown while typing, as the field's description and as an alert; the form does not send.
  await expect(alt(page)).toHaveAccessibleDescription(message);
  await expect(page.getByRole('alert')).toHaveText([message]);
  await post(page).click();
  await expect(alt(page)).toBeFocused();
  await expect(page).toHaveURL(/\/submit\?community=[^&]+$/);
  await page.close();

  const plain = await browser.newContext({ baseURL, javaScriptEnabled: false, storageState: await poster.storageState() });
  const form = await plain.newPage();
  await form.goto(composeIn(world.communities.open.handle));
  await title(form).fill('A long description');
  await form.getByLabel('Image').setInputFiles(pixel);
  await alt(form).fill('a'.repeat(1_001));
  await post(form).click();
  await form.waitForURL(/\/submit\?.*error=alt\.too_long/);
  await expect(form.getByText(message)).toBeVisible();
  await expect(alt(form)).toHaveValue('a'.repeat(1_001));
  await plain.close();
});

test('with scripts off a picture posts as a plain form, and one with a link beside it is refused', async ({ browser, baseURL }) => {
  setUploads(true);
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, storageState: await poster.storageState() });
  const page = await context.newPage();
  await page.goto(composeIn(world.communities.open.handle));
  await title(page).fill('An image without JavaScript');
  await page.getByRole('textbox', { name: 'Link' }).fill('https://example.test/both');
  await page.getByLabel('Image').setInputFiles({ ...pixel, name: 'plain.png' });
  await alt(page).fill('A red pixel, posted plainly');
  await post(page).click();
  await page.waitForURL(/\/submit\?.*error=attachment\.one/);
  await expect(page.getByRole('alert')).toHaveText('A post takes a link or a picture, not both. Leave one of them out.');
  await expect(title(page)).toHaveValue('An image without JavaScript');
  await page.getByRole('textbox', { name: 'Link' }).fill('');
  await page.getByLabel('Image').setInputFiles({ ...pixel, name: 'plain.png' });
  await post(page).click();
  await page.waitForURL(published);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('An image without JavaScript');
  await expect(page.locator('.post-image img')).toHaveAttribute('src', /\/media\/[0-9a-f-]{36}$/);
  await context.close();
});

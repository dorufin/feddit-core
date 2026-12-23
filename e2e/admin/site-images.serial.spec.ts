import { expect, test, type BrowserContextOptions, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { pngChunk } from '../../packages/core/src/media/__fixtures__/containers.ts';
import { readSetting } from '../../packages/core/src/settings/read.ts';
import { siteImagesKey } from '../../packages/core/src/settings/site-images.ts';
import { seedSetting } from '../../packages/core/src/testing/seed-a.ts';
import type { SiteBrand } from '../../packages/schema/src/site-settings.ts';
import { expectAccessible, expectAccessibleOnPhone, type Admin } from '../auth/support.ts';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';
import { seedAdm, signInAdmin } from './support.ts';

// "Logo and favicon" in the admin settings: a picture is used at once, a refused one says why at its field, and neither
// touches what is typed in the form around it. The pictures are the whole site's, so it is a serial spec.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

const noPictures = { logo: null, logo_dark: null, favicon: null };
let page: Page;
let brand: SiteBrand;
test.beforeAll(async ({ browser }) => {
  const { admin } = seedAdm('e2e') as { admin: Admin };
  brand = await readSetting('site.brand');
  // Feddit's theme, whose red text axe passes on a section's container (settings.serial.spec.ts says more).
  await seedSetting('site.brand', 'feddit');
  await seedSetting(siteImagesKey, noPictures);
  page = await (await browser.newContext()).newPage();
  await signInAdmin(page, admin);
});
test.afterAll(async () => {
  await seedSetting(siteImagesKey, noPictures);
  await seedSetting('site.brand', brand);
  await page.context().close();
  await closePools();
});

/** A grey PNG of one shade, so two shades are two pictures. */
function png(width: number, height: number, { shade = 90, claims = width, extra = [] as Buffer[] } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(claims, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width, shade)]);
  const buffer = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    ...extra,
    pngChunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return { name: 'picture.png', mimeType: 'image/png', buffer };
}
const field = (on: Page, name: string) => on.getByRole('group', { name, exact: true });
const shown = (on: Page, name: string) => field(on, name).locator('.adm-ground img[src^="/media/site/"]');

/** expectAccessible in one scheme: the page takes it by a script, whose colours move after emulateMedia has answered. */
async function expectAccessibleIn(on: Page, colorScheme: 'light' | 'dark') {
  await on.emulateMedia({ colorScheme });
  await expect(on.locator('html')).toHaveAttribute('data-muxui-color-scheme', colorScheme);
  await expectAccessible(on);
}

/** Chooses a file as a person does, through the button and the browser's own chooser. */
async function choose(on: Page, button: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = on.waitForEvent('filechooser');
  await on.getByRole('button', { name: button, exact: true }).click();
  await (await chooser).setFiles(file);
}

test('a chosen picture is used at once, replaced and removed, and what is typed around it stays', async () => {
  const console = recordConsole(page);
  await gotoHydrated(page, '/admin/settings');
  await expect(field(page, 'Logo')).toContainText('Feddit’s logo, the default.');
  await expect(field(page, 'Dark mode logo')).toContainText('Feddit’s logo, the default.');
  await expect(field(page, 'Favicon')).toContainText('Feddit’s icon, the default.');
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  await page.getByLabel('Description').fill('Not saved yet.');

  await choose(page, 'Upload logo', png(300, 60));
  await expect(page.getByRole('button', { name: 'Upload logo' })).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByText('Logo saved.')).toBeVisible();
  const replace = page.getByRole('button', { name: 'Replace logo' });
  await expect(replace).toBeFocused();
  await expect(replace).not.toHaveAttribute('aria-busy', 'true');
  // The header's own size: 32px high and in proportion.
  expect(await shown(page, 'Logo').evaluate((img) => [img.clientWidth, img.clientHeight])).toEqual([160, 32]);
  const first = (await shown(page, 'Logo').getAttribute('src'))!;
  expect((await page.request.get(first)).headers()['content-type']).toBe('image/png');
  // The header follows at once, on this page.
  await expect(page.locator('.pb-brand img')).toHaveAttribute('src', first);
  // Dark mode borrows it until it has its own.
  await expect(field(page, 'Dark mode logo')).toContainText('Not set. The light mode logo is used.');
  await expect(shown(page, 'Dark mode logo')).toHaveAttribute('src', first);

  await choose(page, 'Upload dark mode logo', png(300, 60, { shade: 200 }));
  await expect(page.getByText('Dark mode logo saved.')).toBeVisible();
  await expect(shown(page, 'Dark mode logo')).not.toHaveAttribute('src', first);
  await choose(page, 'Upload favicon', png(180, 180));
  await expect(page.getByText('Favicon saved.')).toBeVisible();
  // In a tab and in the phone's bar, light and dark.
  await expect(shown(page, 'Favicon')).toHaveCount(4);
  // The real tab follows too, with the site's icon alone.
  const favicon = (await shown(page, 'Favicon').first().getAttribute('src'))!;
  await expect(page.locator('head link[rel="icon"]')).toHaveCount(1);
  await expect(page.locator('head link[rel="icon"]')).toHaveAttribute('href', favicon);

  await choose(page, 'Replace logo', png(300, 60, { shade: 30 }));
  await expect(shown(page, 'Logo')).not.toHaveAttribute('src', first);

  // On a page of its own, where no toast's time is still running.
  const other = await page.context().newPage();
  await gotoHydrated(other, '/admin/settings');
  for (const colorScheme of ['light', 'dark'] as const) {
    await expectAccessibleIn(other, colorScheme);
  }
  await other.close();

  for (const [remove, upload] of [
    ['Remove logo', 'Upload logo'],
    ['Remove dark mode logo', 'Upload dark mode logo'],
    ['Remove favicon', 'Upload favicon'],
  ] as const) {
    await page.getByRole('button', { name: remove }).click();
    await expect(page.getByRole('button', { name: remove })).toHaveAttribute('aria-busy', 'true');
    // Remove goes with the picture, and focus stays in the field.
    await expect(page.getByRole('button', { name: upload })).toBeFocused();
    await expect(page.getByRole('button', { name: remove })).toHaveCount(0);
  }
  await expect(field(page, 'Logo')).toContainText('Feddit’s logo, the default.');
  await expect(page.locator('.pb-brand img')).toHaveCount(0);
  await expect(page.locator('head link[rel="icon"]')).toHaveCount(2);
  await expect(page.getByLabel('Description')).toHaveValue('Not saved yet.');
  expect(new URL(page.url()).search).toBe('');
  expect(console.hydrationProblems()).toEqual([]);
});

test('each reason a picture is refused is said at its field until the next try, and what cannot pass is not sent', async () => {
  await gotoHydrated(page, '/admin/settings');
  const sent: string[] = [];
  page.on('request', (request) => request.method() === 'POST' && sent.push(new URL(request.url()).pathname));
  const alert = (name: string) => field(page, name).getByRole('alert');
  const animation = pngChunk('acTL', Buffer.from([0, 0, 0, 2, 0, 0, 0, 0]));
  const good = png(200, 200);

  // The browser's own.
  await choose(page, 'Upload logo', { ...good, buffer: Buffer.alloc(8 * 1024 * 1024) });
  await expect(alert('Logo')).toHaveText('This file is over 1\u00a0MB.');
  await expect(page.getByRole('button', { name: 'Upload logo' })).toHaveAccessibleDescription(/^This file is over 1.MB\./);
  await choose(page, 'Upload logo', { ...good, mimeType: 'image/svg+xml', name: 'logo.svg' });
  await expect(alert('Logo')).toHaveText('This file is not a PNG, JPEG or WebP picture.');
  await choose(page, 'Upload favicon', { ...good, mimeType: 'image/webp', name: 'icon.webp' });
  await expect(alert('Favicon')).toHaveText('This file is not a PNG.');
  expect(sent).toEqual([]);

  // The server's.
  for (const [button, name, file, words] of [
    ['Upload logo', 'Logo', { ...good, buffer: good.buffer.subarray(0, 60) }, /^This picture is damaged or incomplete\./],
    ['Upload logo', 'Logo', png(10, 10, { claims: 9000 }), /^This picture is too large\./],
    ['Upload dark mode logo', 'Dark mode logo', png(200, 200, { extra: [animation] }), /^This picture is animated\./],
    ['Upload favicon', 'Favicon', png(200, 190), /^This picture is not square\./],
    ['Upload favicon', 'Favicon', png(100, 100), /^This picture is too small\./],
  ] as const) {
    await choose(page, button, file);
    await expect(alert(name)).toHaveText(words);
    await expect(page.getByRole('button', { name: button, exact: true })).toBeFocused();
  }
  // A field's refusal is its own, and stays while another is tried.
  await expect(alert('Logo')).toHaveText(/^This picture is too large\./);
  await expect(field(page, 'Logo')).toContainText('PNG, JPEG or WebP. Up to 1\u00a0MB.');
  for (const colorScheme of ['light', 'dark'] as const) {
    await expectAccessibleIn(page, colorScheme);
  }
  await choose(page, 'Upload logo', good);
  await expect(page.getByText('Logo saved.')).toBeVisible();
  await expect(alert('Logo')).toHaveCount(0);
});

const asAdmin = async (options: BrowserContextOptions) =>
  page
    .context()
    .browser()!
    .newContext({ ...options, storageState: await page.context().storageState() });

test('an upload that never arrives says so at its field, and what is typed around it stays', async () => {
  await gotoHydrated(page, '/admin/settings');
  await page.getByLabel('Description').fill('Typed before the connection went.');
  await page.context().setOffline(true);
  await choose(page, 'Upload favicon', png(200, 200));
  await expect(field(page, 'Favicon').getByRole('alert')).toHaveText('Nothing was saved. Try again.');
  await page.context().setOffline(false);
  await expect(page.getByLabel('Description')).toHaveValue('Typed before the connection went.');
});

test('with scripts off, on a phone, the same fields post plainly and the page comes back at them', async () => {
  const context = await asAdmin({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const plain = await context.newPage();
  await plain.goto('/admin/settings');
  await field(plain, 'Dark mode logo')
    .getByLabel('Dark mode logo', { exact: true })
    .setInputFiles(png(200, 40, { shade: 220 }));
  await field(plain, 'Dark mode logo').getByRole('button', { name: 'Upload dark mode logo' }).click();
  await plain.waitForURL('**/admin/settings?saved=logo_dark#image-logo_dark');
  await expect(field(plain, 'Dark mode logo').getByRole('status')).toHaveText('Dark mode logo saved.');
  await expect(field(plain, 'Dark mode logo').getByRole('status')).toBeInViewport();
  await expect(shown(plain, 'Dark mode logo')).toHaveCount(1);

  // Eight megabytes, which nothing in the browser stops here.
  await field(plain, 'Favicon')
    .getByLabel('Favicon', { exact: true })
    .setInputFiles({ ...png(1, 1), buffer: Buffer.alloc(8 * 1024 * 1024) });
  await field(plain, 'Favicon').getByRole('button', { name: 'Upload favicon' }).click();
  await plain.waitForURL('**/admin/settings?form=favicon&error=site_image.too_large#image-favicon');
  await expect(field(plain, 'Favicon').getByRole('alert')).toHaveText('This file is over 1\u00a0MB.');
  await expect(field(plain, 'Favicon').getByRole('alert')).toBeInViewport();
  // It is not Save's answer.
  await expect(plain.getByText('Nothing was saved.')).toHaveCount(0);

  await field(plain, 'Dark mode logo').getByRole('button', { name: 'Remove dark mode logo' }).click();
  await expect(field(plain, 'Dark mode logo').getByRole('status')).toHaveText('Dark mode logo removed.');
  await context.close();
});

test('at 390px the fields stand one under another within the page', async () => {
  const context = await asAdmin({ viewport: { width: 390, height: 844 } });
  const phone = await context.newPage();
  await gotoHydrated(phone, '/admin/settings');
  const [logo, dark] = await Promise.all(['Logo', 'Dark mode logo'].map((name) => field(phone, name).boundingBox()));
  expect(dark!.x).toBe(logo!.x);
  expect(dark!.y).toBeGreaterThan(logo!.y + logo!.height);
  expect(await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expectAccessibleOnPhone(phone);
  await context.close();
});

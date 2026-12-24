import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, landed, signIn } from '../auth/support.ts';
import { opensAndCloses, openPost, openWithPictures, reach, seedPictures, viewer, type PictureSeed } from '../support/pictures.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The pictures of a post's own page in the viewer: an image post's, those in a post's text (prose.tsx), and one in the
// community's description beside Create post. The viewer itself, its zoom and its swipe are e2e/feeds/picture-viewer.spec.ts's.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let seed: PictureSeed;
test.beforeAll(() => {
  seed = seedPictures();
});

const sizes = { computer: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const post = (page: Page) => page.getByRole('link', { name: `View picture: Picture ${seed.suffix}` });
const text = (page: Page) => page.locator('.post-text');
const inText = (page: Page, name: string) => text(page).getByRole('button', { name, exact: true });

for (const [device, viewport] of Object.entries(sizes))
  test.describe(device, () => {
    test.use({ viewport });

    test('an image post’s picture opens alone, and closes back to its place', async ({ page }) => {
      await openPost(page, seed.image);
      // Room to scroll, so the place is worth keeping.
      await page.addStyleTag({ content: '.post-image { margin-block-start: 60vh; }' });
      await opensAndCloses(page, post(page), `Picture ${seed.suffix}`);
    });

    test('a picture in a post’s text opens alone, and closes back to its place', async ({ page }) => {
      await openPost(page, seed.text);
      await opensAndCloses(page, inText(page, 'View picture: A hill at dusk'), 'A hill at dusk');
      await opensAndCloses(page, inText(page, 'View picture'), 'Picture');
    });

    test('the page and the open viewer pass axe in both schemes', async ({ page }) => {
      await openPost(page, seed.text);
      const picture = inText(page, 'View picture: A hill at dusk');
      await reach(picture);
      for (const scheme of ['light', 'dark']) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-muxui-color-scheme', value), scheme);
        await expect(picture).toHaveCSS('cursor', 'zoom-in');
        if (device === 'computer') await expectAccessible(page);
        await picture.click();
        await expect(viewer(page)).toBeFocused();
        await expectAccessible(page);
        await page.keyboard.press('Escape');
        await expect(viewer(page)).toHaveCount(0);
      }
    });
  });

test('from the keyboard: Tab reaches a picture, Enter and Space open it, and the page does not scroll', async ({ page }) => {
  await openPost(page, seed.text);
  await reach(inText(page, 'View picture: A hill at dusk'));
  await inText(page, 'View picture: A hill at dusk').focus();
  await page.keyboard.press('Tab');
  const picture = inText(page, 'View picture');
  await expect(picture).toBeFocused();
  await expect(picture).toHaveCSS('outline-style', 'solid');
  const y = await page.evaluate(() => scrollY);
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    await expect(viewer(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(viewer(page).getByRole('button', { name: 'Close' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(viewer(page)).toHaveCount(0);
    await expect(picture).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(y);
  }
});

test('an image post’s picture is still a link to its address: with a modifier key, and without scripts', async ({ page, browser }) => {
  await openPost(page, seed.image);
  await reach(post(page));
  const address = (await post(page).getAttribute('href'))!;
  expect(address).toMatch(/\/media\/wide\.svg$/);
  const tab = page.context().waitForEvent('page');
  await post(page).click({ modifiers: ['ControlOrMeta'] });
  await expect(await tab).toHaveURL(address);
  await expect(viewer(page)).toHaveCount(0);

  const plain = await browser.newContext({ javaScriptEnabled: false });
  const bare = await plain.newPage();
  await bare.goto(`/post/${seed.image}`);
  const link = bare.locator('.post-image');
  await expect(link).toHaveAttribute('href', address);
  await expect(link).toHaveAccessibleName(`Picture ${seed.suffix}`);
  await expect(link).not.toHaveAttribute('aria-haspopup');
  await bare.goto(`/post/${seed.text}`);
  await expect(bare.locator('.post-text [role="button"]')).toHaveCount(0);
  await plain.close();
});

test('an image post’s picture is named by the author’s alt text where there is one, on the page and in the viewer', async ({
  page,
  browser,
}) => {
  const alt = 'A road across the plain';
  await openPost(page, seed.described);
  const link = page.getByRole('link', { name: `View picture: ${alt}` });
  await expect(link.locator('img')).toHaveAttribute('alt', alt);
  await reach(link);
  await link.click();
  await expect(viewer(page)).toHaveAccessibleName(alt);

  const plain = await browser.newContext({ javaScriptEnabled: false });
  const bare = await plain.newPage();
  await bare.goto(`/post/${seed.described}`);
  await expect(bare.locator('.post-image')).toHaveAccessibleName(alt);
  await plain.close();
});

test('an emoji, a picture in the author’s link and one that did not load are not buttons', async ({ page }) => {
  await openPost(page, seed.text);
  const lost = text(page).getByAltText('Lost');
  await lost.scrollIntoViewIfNeeded();
  for (const alt of [':smile:', 'Linked']) await reach(text(page).getByAltText(alt));
  await expect(lost).not.toHaveAttribute('role');
  for (const alt of [':smile:', 'Linked']) await expect(text(page).getByAltText(alt)).not.toHaveAttribute('role');
  await text(page).getByAltText(':smile:').click();
  await expect(viewer(page)).toHaveCount(0);
  await page.context().route('https://example.test/linked', (route) => route.fulfill({ contentType: 'text/plain', body: 'linked' }));
  const away = page.context().waitForEvent('request', (request) => request.url() === 'https://example.test/linked');
  await text(page).getByAltText('Linked').click();
  await away;
});

test('a picture under a spoiler is covered: the first press shows it, the next opens it', async ({ page }) => {
  await openPost(page, seed.text);
  const picture = text(page).getByAltText('The end');
  await reach(picture);
  const covered = () => picture.evaluate((el) => getComputedStyle(el).objectPosition.startsWith('-'));
  await expect(picture).not.toHaveAttribute('role');
  expect(await covered()).toBe(true);
  await picture.click();
  await expect(viewer(page)).toHaveCount(0);
  await expect(inText(page, 'View picture: The end')).toBeVisible();
  const reveal = inText(page, 'Reveal spoiler');
  await expect(reveal).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(0, 0);
  expect(await covered()).toBe(false);

  await picture.click();
  await expect(viewer(page)).toHaveAccessibleName('The end');
  await page.keyboard.press('Escape');
  await expect(viewer(page)).toHaveCount(0);
  await expect(picture).toBeFocused();
  // Opening it covered nothing again; its own control does, and takes the way in away.
  await expect(reveal).toHaveAttribute('aria-pressed', 'true');
  await reveal.press('Enter');
  await expect(picture).not.toHaveAttribute('role');
  await page.mouse.move(0, 0);
  expect(await covered()).toBe(true);
});

test('under reduced motion the viewer fades in place, and the picture stays on the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPost(page, seed.text);
  const picture = inText(page, 'View picture: A hill at dusk');
  await reach(picture);
  await picture.click();
  await expect(viewer(page)).toHaveCSS('opacity', '1');
  await expect(picture).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(viewer(page)).toHaveCount(0);
  await expect(picture).toBeFocused();
});

for (const [what, viewport] of [
  // As narrow as shows the info button beside the site's name.
  ['sheet', { width: 600, height: 844 }],
  ['popover', { width: 1000, height: 900 }],
] as const)
  test(`a picture in a community’s description opens over the ${what} it is in, which is still open after`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await gotoHydrated(page, '/auth/sign-in');
    await signIn(page, `@${seed.reader.name}`, seed.reader.password);
    await landed(page, '/');
    await openWithPictures(page, `/submit?community=${seed.community}`);
    await page.getByRole('button', { name: 'About this community' }).click();
    const info = page.getByRole('dialog', { name: 'About this community', exact: true });
    const picture = info.getByRole('button', { name: 'View picture: A tag' });
    const close = viewer(page).getByRole('button', { name: 'Close' });
    for (const leave of [() => page.keyboard.press('Escape'), () => close.click(), () => page.goBack()]) {
      await reach(picture);
      await picture.click();
      await expect(viewer(page)).toBeFocused();
      await expect(viewer(page)).toHaveAccessibleName('A tag');
      // A press on the picture is the viewer's, not one outside the dialog.
      await viewer(page).locator('.pb-viewer__picture').click();
      await expect(viewer(page)).toHaveAttribute('data-zoomed', '');
      await leave();
      await expect(viewer(page)).toHaveCount(0);
      await expect(picture).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await expect(info).toHaveCount(0);
  });

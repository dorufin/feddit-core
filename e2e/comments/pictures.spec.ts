import { expect, test } from '@playwright/test';
import { opensAndCloses, openPost, reach, seedPictures, viewer, type PictureSeed } from '../support/pictures.ts';

// A picture in a comment opens in the viewer (prose.tsx; the rest of it is e2e/post/picture.spec.ts's).
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let seed: PictureSeed;
test.beforeAll(() => {
  seed = seedPictures();
});

for (const [device, viewport] of Object.entries({ computer: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }))
  test(`a comment’s picture opens alone, and closes back to its place, on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openPost(page, seed.thread);
    await opensAndCloses(page, page.getByRole('button', { name: 'View picture: A tower' }), 'A tower');
  });

test.describe('with a finger', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('a tap on a comment’s picture opens it, and the comment stays open', async ({ page }) => {
    await openPost(page, seed.thread);
    const picture = page.getByRole('button', { name: 'View picture: A tower' });
    await reach(picture);
    await picture.tap();
    await expect(viewer(page)).toBeFocused();
    await viewer(page).getByRole('button', { name: 'Close' }).tap();
    await expect(viewer(page)).toHaveCount(0);
    await expect(picture).toBeFocused();
    await expect(page.locator(`#comment-${seed.comment} > .pb-comment__head > .pb-comment__fold`)).toHaveAttribute('aria-expanded', 'true');
  });
});

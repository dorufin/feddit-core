import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';

// Every time on the site is in the visitor's own zone (ui/components/time.tsx): the server prints UTC, a script in
// the head puts it in the browser's zone before it is painted, and React keeps it there. Every other spec runs in UTC
// (playwright.config.ts); these run in Tokyo, nine hours ahead with no daylight saving.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.use({ timezoneId: 'Asia/Tokyo' });

let seed: { post: string; community: string };
test.beforeAll(() => {
  const out = execFileSync('node', ['e2e/shell/seed-times.ts'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' });
  seed = JSON.parse(out) as typeof seed;
});

const posted = { utc: 'Nov 3, 2026, 03:30 PM UTC', tokyo: 'Nov 4, 2026, 12:30 AM GMT+9' };
/** Text with every space a plain one: Node and browsers differ on the space before AM and PM. */
const plain = (text: string) => text.replace(/\s/g, ' ');
const texts = async (locator: Locator) => (await locator.allTextContents()).map(plain);

test('a post’s time is in the visitor’s zone, named, and neither a cookie, storage nor a request carries the zone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const log = recordConsole(page);
  const sent: string[] = [];
  page.on('request', (request) => sent.push(JSON.stringify([request.url(), request.headers(), request.postData()])));
  // The server's page, whoever asks: UTC, and said so.
  const html = plain(await (await page.request.get(`/post/${seed.post}`)).text());
  expect(html).toContain(`data-time="date-time">${posted.utc}</time>`);
  expect(html).not.toContain('GMT+9');

  await gotoHydrated(page, `/post/${seed.post}`);
  const time = page.locator('.pb-rail time').first();
  await expect(time).toHaveText(posted.tokyo);
  await expect(time).toHaveAttribute('title', /GMT\+9$/);
  // The age's exact date, which follows hydration.
  await expect(page.locator('.post .pb-post__meta time')).toHaveAttribute('title', /GMT\+9$/);
  await page.waitForLoadState('networkidle');
  expect(log.hydrationProblems()).toEqual([]);

  const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  const all = [...sent, kept, JSON.stringify(await page.context().cookies())].join('\n');
  expect(all).not.toMatch(/Tokyo|GMT(?:\+|%2B)9/i);
});

test('the page’s times are in the visitor’s zone before any of the site’s scripts run', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/*', (route) => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));
  await page.goto(`/post/${seed.post}`);
  await expect(page.locator('.pb-rail time').first()).toHaveText(posted.tokyo);
  await page.goto(`/modlog?community=${seed.community}`);
  expect(await texts(page.locator('.modlog-time'))).toEqual(['00:30', '23:30', '05:00']);
  await expect(page.locator('.modlog-head')).toContainText('Times are in your time zone.');
  await expect(page.locator('html')).not.toHaveAttribute('data-hydrated', '1');
});

test('the modlog groups its lines by the visitor’s day', async ({ page }) => {
  const log = recordConsole(page);
  await gotoHydrated(page, `/modlog?community=${seed.community}`);
  // UTC's days hold the first two lines, then the third; Tokyo's the first, then the other two.
  const days = page.locator('.modlog-body section');
  await expect(days).toHaveCount(2);
  await expect(days.locator('h2')).toHaveText(['Wed, Nov 4, 2026', 'Tue, Nov 3, 2026']);
  expect(await texts(days.nth(0).locator('.modlog-time'))).toEqual(['00:30']);
  expect(await texts(days.nth(1).locator('.modlog-time'))).toEqual(['23:30', '05:00']);
  await expect(page.locator('.modlog-time time').first()).toHaveAttribute('title', /GMT\+9$/);
  await expect(page.locator('.modlog-head')).toContainText('Times are in your time zone.');
  await page.waitForLoadState('networkidle');
  expect(log.hydrationProblems()).toEqual([]);
});

test('without scripts times are in UTC and say so', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`/post/${seed.post}`);
  await expect(page.locator('.pb-rail time').first()).toHaveText(posted.utc);
  await page.goto(`/modlog?community=${seed.community}`);
  await expect(page.locator('.modlog-head')).toContainText('Times are in UTC.');
  expect(await texts(page.locator('.modlog-body h2'))).toEqual(['Tue, Nov 3, 2026', 'Mon, Nov 2, 2026']);
  await context.close();
});

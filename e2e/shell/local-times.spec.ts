import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';

// Every time on the site is in the visitor's own zone (ui/components/time.tsx): the server prints UTC, a script in
// the head puts it in the browser's zone before it is painted, and React keeps it there. Every other spec runs in UTC
// (playwright.config.ts); these run in Tokyo, nine hours ahead with no daylight saving, and the modlog in Los Angeles too.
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
/** Only the scripts written in the page itself run: what a visitor has before the site's own arrive, or if they never do. */
const inlineScriptsOnly = (page: Page) =>
  page.route('**/*', (route) => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));

/** The modlog as it reads: each heading on show, with the clock times of the rows under it. */
const days = (page: Page) =>
  page.locator('.modlog-body').evaluate((body) => {
    const read: [string, ...string[]][] = [];
    for (const child of body.children) {
      if (child.matches('.modlog-day') && child.checkVisibility()) read.push([child.textContent]);
      else if (child.matches('article')) read.at(-1)!.push(child.querySelector('.modlog-time')!.textContent);
    }
    return read;
  });

test('a post’s time is in the visitor’s zone, named, and neither a cookie, storage nor a request carries the zone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const log = recordConsole(page);
  const sent: string[] = [];
  page.on('request', (request) => sent.push(JSON.stringify([request.url(), request.headers(), request.postData()])));
  // The server's page, whoever asks: UTC, and said so.
  const html = plain(await (await page.request.get(`/post/${seed.post}`)).text());
  expect(html).toContain(`data-pb-time="date-time">${posted.utc}</time>`);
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

test('a post’s time is in the visitor’s zone before any of the site’s scripts run', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await inlineScriptsOnly(page);
  await page.goto(`/post/${seed.post}`);
  await expect(page.locator('.pb-rail time').first()).toHaveText(posted.tokyo);
  await expect(page.locator('html')).not.toHaveAttribute('data-hydrated', '1');
});

// Four rows whose days fall differently in each zone (seed-times.ts).
const modlogs = {
  'Asia/Tokyo': [
    ['Wed, Nov 4, 2026', '00:30'],
    ['Tue, Nov 3, 2026', '23:30', '11:00', '05:00'],
  ],
  'America/Los_Angeles': [
    ['Tue, Nov 3, 2026', '07:30', '06:30'],
    ['Mon, Nov 2, 2026', '18:00', '12:00'],
  ],
};
for (const [timezoneId, expected] of Object.entries(modlogs)) {
  test.describe(`the modlog in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('has each row under its own day before any of the site’s scripts run', async ({ page }) => {
      await inlineScriptsOnly(page);
      await page.goto(`/modlog?community=${seed.community}`);
      expect(await days(page)).toEqual(expected);
      await expect(page.locator('.modlog-head')).toContainText('Times are in your time zone.');
      await expect(page.locator('html')).not.toHaveAttribute('data-hydrated', '1');
    });

    test('has the same once hydrated', async ({ page }) => {
      const log = recordConsole(page);
      await gotoHydrated(page, `/modlog?community=${seed.community}`);
      await page.waitForLoadState('networkidle');
      expect(await days(page)).toEqual(expected);
      // A screen reader meets the headings on show, and no hidden one.
      await expect(page.getByRole('main').getByRole('heading', { level: 2, name: /, \d{4}$/ })).toHaveText(expected.map(([day]) => day!));
      await expect(page.locator('.modlog-time time').first()).toHaveAttribute('title', /GMT\+9$| PST$/);
      await expect(page.locator('.modlog-head')).toContainText('Times are in your time zone.');
      expect(log.hydrationProblems()).toEqual([]);
    });
  });
}

test('without scripts times are in UTC and say so', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`/post/${seed.post}`);
  await expect(page.locator('.pb-rail time').first()).toHaveText(posted.utc);
  await page.goto(`/modlog?community=${seed.community}`);
  await expect(page.locator('.modlog-head')).toContainText('Times are in UTC.');
  expect(await days(page)).toEqual([
    ['Tue, Nov 3, 2026', '15:30', '14:30', '02:00'],
    ['Mon, Nov 2, 2026', '20:00'],
  ]);
  await context.close();
});

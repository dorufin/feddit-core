import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// The budget for a 500-comment thread that reaches level 50: the server sends its page in under 200 ms, best of 5,
// on the built server and the lane database. CI's runners differ: the same page is well under 200 ms on most and
// took 252 ms on a slow one, so there it has 350 ms, which still catches a page that has become about twice as slow.
// Serial, so it runs on its own: beside another worker's specs on the same runner it measured the runner, not the
// page. What the page draws of the thread is checked in comments.spec.ts.
const budget = process.env.CI ? 350 : 200;
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let big: string;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-d.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  big = (JSON.parse(out) as { posts: { big: string } }).posts.big;
});

test('a 500-comment thread that reaches level 50 is rendered within its budget', async ({ page }) => {
  const path = `/post/${big}`;
  // Anonymous, so the request context is enough. The first request warms the server.
  await page.request.get(path);
  const times: number[] = [];
  for (let run = 0; run < 5; run++) {
    const started = performance.now();
    const response = await page.request.get(path);
    await response.body();
    times.push(performance.now() - started);
    expect(response.status()).toBe(200);
  }
  const best = Math.min(...times);
  expect(best, `best of ${times.length}: ${times.map((time) => time.toFixed(0)).join(', ')} ms`).toBeLessThan(budget);
});

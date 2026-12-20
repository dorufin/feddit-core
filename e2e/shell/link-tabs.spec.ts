import { expect, test, type Locator, type Page } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// LinkTabs are Mux TabNav: a nav of real links with Mux Tabs' look and motion. The kit's samples link to
// /kit?tab=<label>, so following one is a client-side navigation that changes the current tab.
test.beforeEach(({ request }) => skipWithoutKit(request));

const variants = ['underline', 'segment'] as const;
const linkTabs = (page: Page, variant: string) => page.getByTestId(`kit-tabs-${variant}`).getByRole('navigation');

/**
 * The selected mark's box and the box it should cover: the current tab's label (underline) or the tab (segment, and
 * overflow, which an underline row is on a phone).
 */
const markAndTarget = (nav: Locator) =>
  nav.evaluate((root) => {
    const box = (element: Element) => {
      const { left, width } = element.getBoundingClientRect();
      return { left: Math.round(left), width: Math.round(width) };
    };
    const current = root.querySelector('[aria-current="page"]')!;
    return {
      mark: box(root.querySelector('.muxui-tabs__motion-underline')!),
      target: box((root as HTMLElement).dataset.muxuiVariant === 'underline' ? current.querySelector('.muxui-tabs__tab-label')! : current),
    };
  });

for (const width of [1280, 390]) {
  test(`at ${width}px following a tab slides the selected mark to it, in both variants`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await slides(page);
  });
}

async function slides(page: Page) {
  await gotoHydrated(page, '/kit');
  const before = Object.fromEntries(await Promise.all(variants.map(async (v) => [v, await markAndTarget(linkTabs(page, v))] as const)));
  // Tag each nav, so a remount shows, and record the mark's left edge on every frame until the move settles.
  await page.evaluate(() => {
    const samples: Record<string, number[]> = {};
    // The nav shown: an underline row is two, one per width.
    for (const nav of [...document.querySelectorAll<HTMLElement>('[data-testid^="kit-tabs-"] nav')].filter((nav) =>
      nav.checkVisibility(),
    )) {
      const variant = nav.closest<HTMLElement>('[data-testid]')!.dataset.testid!.replace('kit-tabs-', '');
      (nav as HTMLElement & { kept?: true }).kept = true;
      const mark = nav.querySelector<HTMLElement>('.muxui-tabs__motion-underline')!;
      const lefts: number[] = (samples[variant] = []);
      const start = performance.now();
      const frame = () => {
        lefts.push(mark.getBoundingClientRect().left);
        if (performance.now() - start < 2000) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    (window as Window & { markLefts?: typeof samples }).markLefts = samples;
  });
  await linkTabs(page, 'underline').getByRole('link', { name: 'About' }).click();
  await page.waitForURL(/\/kit\?tab=About$/);
  await page.waitForTimeout(2100);

  const lefts = await page.evaluate(() => (window as Window & { markLefts?: Record<string, number[]> }).markLefts!);
  for (const variant of variants) {
    const nav = linkTabs(page, variant);
    await expect(nav.getByRole('link', { name: 'About' }), variant).toHaveAttribute('aria-current', 'page');
    expect(await nav.evaluate((element) => (element as HTMLElement & { kept?: true }).kept), `${variant}: the row stayed mounted`).toBe(
      true,
    );
    const after = await markAndTarget(nav);
    expect(after.mark, `${variant}: the mark ends on the new tab`).toEqual(after.target);
    expect(after.mark.left, `${variant}: the mark moved`).toBeGreaterThan(before[variant]!.mark.left);
    // A slide passes through positions between the two tabs; a jump goes straight from one to the other.
    const between = lefts[variant]!.filter((left) => left > before[variant]!.mark.left + 1 && left < after.mark.left - 1);
    expect(between.length, `${variant}: the mark slid rather than jumped`).toBeGreaterThan(0);
  }
}

test('with scripts off, the current tab is marked and a tab is a link that loads its page', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/kit?tab=Comments');
  for (const variant of variants) {
    const links = linkTabs(page, variant).getByRole('link');
    await expect(links).toHaveText(['Posts', 'Comments', 'About']);
    await expect(links.nth(1), variant).toHaveAttribute('aria-current', 'page');
    await expect(linkTabs(page, variant).locator('[aria-current]'), variant).toHaveCount(1);
    // Mux's static rules draw the selected look before any script: the label's underline, or the segment's fill.
    const looks = await links.evaluateAll(
      (tabs, variant) =>
        tabs.map((tab) =>
          variant === 'underline'
            ? getComputedStyle(tab.querySelector('.muxui-tabs__tab-label')!, '::after').height
            : getComputedStyle(tab).backgroundColor,
        ),
      variant,
    );
    expect(looks[1], `${variant}: the current tab looks selected`).not.toBe(looks[0]);
    expect(looks[0], `${variant}: the other tabs look alike`).toBe(looks[2]);
  }
  await linkTabs(page, 'segment').getByRole('link', { name: 'About' }).click();
  await page.waitForURL(/\/kit\?tab=About$/);
  await expect(linkTabs(page, 'segment').getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
  await context.close();
});

test('on a phone an underline row is the overflow variant, and with scripts off it scrolls natively, without arrows', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 800 } });
  const page = await context.newPage();
  await page.goto('/kit?tab=Comments');
  const nav = linkTabs(page, 'underline');
  await expect(nav).toHaveCount(1);
  await expect(nav).toHaveAttribute('data-muxui-variant', 'overflow');
  await expect(nav.getByRole('link', { name: 'Comments' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('button')).toHaveCount(0);
  // A label longer than the screen: the row stays one line and scrolls inside itself.
  const scrolled = await nav.evaluate((root) => {
    root.querySelector('.muxui-tabs__tab-label')!.textContent = 'Gemeinschaftsmoderationsprotokolleinträge';
    const viewport = root.querySelector<HTMLElement>('.muxui-tabs__motion-overflow-viewport')!;
    const tops = [...root.querySelectorAll('.muxui-tabs__tab')].map((tab) => Math.round(tab.getBoundingClientRect().top));
    viewport.scrollLeft = 100;
    return { oneLine: new Set(tops).size === 1, scrollLeft: viewport.scrollLeft, right: root.getBoundingClientRect().right };
  });
  expect(scrolled.oneLine).toBe(true);
  expect(scrolled.scrollLeft).toBeGreaterThan(0);
  expect(scrolled.right).toBeLessThanOrEqual(320);
  await context.close();
});

import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { prefsCookie } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The six shared pieces (packages/ui/src/components: Badge, Notice, LinkTabs, Pager, FactList,
// EmptyState) on the pages that render them, at a phone and a desktop width in both schemes: no
// sideways page scroll, a current tab that looks different from its siblings, Badge text that
// meets 4.5:1 on its own fill, long translated labels that wrap instead of overflowing, and a
// current tab that stays marked in forced colours (Windows high contrast). Screenshots go to
// UI_PIECES_SHOTS when it is set, else to e2e/artifacts/ui-pieces.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Seed = { owner: { name: string }; bot: { handle: string } };

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-e1.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

const shots = process.env.UI_PIECES_SHOTS ?? join(import.meta.dirname, '../artifacts/ui-pieces');
mkdirSync(shots, { recursive: true });

const widths = [320, 1280] as const;
const schemes = ['light', 'dark'] as const;
/** Mux's tones, and the roles we colour ourselves (badge.css). */
const tones = ['neutral', 'brand', 'success', 'warning', 'error'] as const;
const roles = ['admin', 'moderator', 'op', 'bot'] as const;
/** A label as long as a German translation can get, with a word too long for a phone line. */
const longLabel = 'Beiträge und Kommentare der abonnierten Gemeinschaften Gemeinschaftsmoderationsprotokolleinträge';

/** Each page and the pieces it shows (signed out, so no sign-in budget is spent). */
const pages = () => [
  // The facts are the About tab's where the aside gives way.
  { name: 'profile', path: `/u/${seed.owner.name}?tab=about`, pieces: ['.pb-link-tabs', '.pb-facts'] },
  { name: 'bot', path: `/u/${seed.bot.handle}?tab=about`, pieces: ['.muxui-badge', '.pb-facts'] },
  // A search that matches nothing on page 2: segment tabs, the empty state and a pager with Previous.
  { name: 'directory', path: '/communities?q=zzqq-no-such-community&page=2', pieces: ['.pb-link-tabs', '.pb-empty-state', '.pb-pager'] },
  { name: 'sign-in-refused', path: '/auth/sign-in?error=credentials.invalid', pieces: ['.muxui-banner[data-muxui-placement="inline"]'] },
];

async function open(browser: Browser, path: string, width: number, scheme: 'light' | 'dark', options: { forcedColors?: 'active' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, ...options });
  const page = await context.newPage();
  await context.addCookies([{ ...prefsCookie('card', scheme), url: test.info().project.use.baseURL! }]);
  await gotoHydrated(page, path);
  return { context, page };
}

/** How far the page scrolls sideways (0 when it does not). */
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The computed properties that tell a tab apart, for the current tab and for each sibling. */
function tabLooks(page: Page, nav: string) {
  return page.locator(nav).evaluate((root) => {
    const look = (element: Element) => {
      const style = getComputedStyle(element);
      return [
        style.color,
        style.backgroundColor,
        style.borderBlockEndWidth,
        style.borderBlockEndColor,
        style.borderBlockStartWidth,
        style.textDecorationLine,
        style.outlineStyle,
        style.fontWeight,
      ].join('|');
    };
    const tabs = [...root.querySelectorAll('.muxui-tabs__tab')];
    const current = tabs.find((tab) => tab.getAttribute('aria-current') === 'page');
    return { current: current ? look(current) : null, others: tabs.filter((tab) => tab !== current).map(look) };
  });
}

/**
 * Text contrast of every badge on the page against its own fill (composited over whatever is
 * behind it when the fill is translucent). Colours are read through a canvas, so any colour space
 * the browser computes (oklch, color-mix) comes back as sRGB.
 */
function badgeContrasts(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = (colour: string): [number, number, number, number] => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = 'black';
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!, a! / 255];
    };
    const over = (top: number[], bottom: number[]) => top.slice(0, 3).map((value, i) => value * top[3]! + bottom[i]! * (1 - top[3]!));
    /** The opaque colour behind an element: its own background over its ancestors'. */
    const behind = (element: Element | null): number[] => {
      if (!element) return [255, 255, 255, 1];
      const own = rgba(getComputedStyle(element).backgroundColor);
      return own[3] >= 1 ? own : [...over(own, behind(element.parentElement)), 1];
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((value) => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    return [...document.querySelectorAll<HTMLElement>('.muxui-badge')].map((badge) => {
      const fill = behind(badge);
      const text = over(rgba(getComputedStyle(badge).color), fill);
      const [light, dark] = [luminance(text), luminance(fill)].sort((a, b) => b - a);
      return { badge: `${badge.className} ${badge.dataset.muxuiTone}`, ratio: Math.round(((light! + 0.05) / (dark! + 0.05)) * 100) / 100 };
    });
  });
}

/** Adds one badge of every tone to the page, so each tone is measured on the real stylesheet. */
function addEveryTone(page: Page) {
  return page.evaluate(
    (all) => {
      const row = document.createElement('p');
      row.dataset.testid = 'every-tone';
      for (const { tone, role } of all) {
        const badge = document.createElement('span');
        badge.className = role ? `muxui-badge pb-badge--${role}` : 'muxui-badge';
        badge.dataset.muxuiTone = tone;
        badge.dataset.muxuiVariant = 'soft';
        badge.textContent = role ?? tone;
        row.append(badge, ' ');
      }
      document.querySelector('main')!.prepend(row);
    },
    [...tones.map((tone) => ({ tone, role: undefined })), ...roles.map((role) => ({ tone: 'neutral', role }))],
  );
}

for (const scheme of schemes) {
  for (const width of widths) {
    test(`the pieces at ${width}px in ${scheme}: no sideways scroll, a distinct current tab, readable badges`, async ({ browser }) => {
      for (const { name, path, pieces } of pages()) {
        const { context, page } = await open(browser, path, width, scheme);
        await expect(page.locator('html')).toHaveAttribute('data-scheme', scheme);
        // An underline row is two navs, one shown per width (link-tabs.css): the shown one.
        for (const piece of pieces)
          await expect(page.locator(piece).filter({ visible: true }).first(), `${name} shows ${piece}`).toBeVisible();
        await addEveryTone(page);
        await page.screenshot({ path: join(shots, `${name}-${width}-${scheme}.png`), fullPage: true });

        expect(await sideways(page), `${name} scrolls sideways`).toBe(0);
        for (const nav of await page.locator('nav.pb-link-tabs:visible').all()) {
          const label = await nav.getAttribute('aria-label');
          const looks = await tabLooks(page, `nav.pb-link-tabs[aria-label="${label}"]:visible`);
          expect(looks.current, `${name}: ${label} has a current tab`).not.toBeNull();
          for (const other of looks.others) expect(other, `${name}: ${label}'s current tab looks like a sibling`).not.toBe(looks.current);
        }
        for (const { badge, ratio } of await badgeContrasts(page)) {
          expect(ratio, `${name}: ${badge} contrast in ${scheme}`).toBeGreaterThanOrEqual(4.5);
        }
        await context.close();
      }
    });
  }
}

test('a long translated tab label wraps inside a 320px screen in a segment row', async ({ browser }) => {
  const { context, page } = await open(browser, '/communities', 320, 'light');
  const tab = page.locator('nav.pb-link-tabs:visible').first().locator('.muxui-tabs__tab').first();
  await tab.evaluate((tab, label) => (tab.textContent = label), longLabel);
  await page.screenshot({ path: join(shots, 'long-tab-segment-320.png'), fullPage: true });
  expect(await sideways(page), '/communities scrolls sideways').toBe(0);
  expect(await tab.evaluate((tab) => tab.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  await context.close();
});

test("on a phone an underline row is Mux's overflow row: one line that scrolls inside the screen, with arrows", async ({ browser }) => {
  const { context, page } = await open(browser, `/u/${seed.owner.name}`, 320, 'light');
  // The profile's tabs: one nav exposed, the overflow one.
  const nav = page.getByRole('navigation', { name: 'Activity', exact: true });
  await expect(nav).toHaveCount(1);
  await expect(nav).toHaveAttribute('data-muxui-variant', 'overflow');
  await nav
    .locator('.muxui-tabs__tab-label')
    .first()
    .evaluate((label, text) => (label.textContent = text), longLabel);
  await page.screenshot({ path: join(shots, 'long-tab-underline-320.png'), fullPage: true });
  expect(await sideways(page), 'the profile scrolls sideways').toBe(0);
  const row = await nav.evaluate((root) => {
    const viewport = root.querySelector('.muxui-tabs__motion-overflow-viewport')!;
    return {
      right: root.getBoundingClientRect().right,
      tops: [...root.querySelectorAll('.muxui-tabs__tab')].map((tab) => Math.round(tab.getBoundingClientRect().top)),
      scrolls: viewport.scrollWidth > viewport.clientWidth,
    };
  });
  expect(row.right).toBeLessThanOrEqual(320);
  expect(new Set(row.tops).size, 'the tabs are on one line').toBe(1);
  expect(row.scrolls, 'the row scrolls sideways inside itself').toBe(true);
  await expect(nav.getByRole('button', { name: 'Scroll tabs right' })).toBeVisible();
  await context.close();

  // Above a phone the same row is underline.
  const wide = await open(browser, `/u/${seed.owner.name}`, 1280, 'light');
  const underline = wide.page.getByRole('navigation', { name: 'Activity', exact: true });
  await expect(underline).toHaveCount(1);
  await expect(underline).toHaveAttribute('data-muxui-variant', 'underline');
  await wide.context.close();
});

test('the current tab stays marked in forced colours, in both variants', async ({ browser }) => {
  for (const { path, variant } of [
    { path: `/u/${seed.owner.name}`, variant: 'underline' },
    { path: '/communities', variant: 'segment' },
  ]) {
    const { context, page } = await open(browser, path, 1280, 'light', { forcedColors: 'active' });
    const nav = `nav.pb-link-tabs:has([data-muxui-tabs-variant="${variant}"])`;
    await page
      .locator(nav)
      .filter({ visible: true })
      .first()
      .screenshot({ path: join(shots, `forced-colours-${variant}.png`) });
    // Forced colours replace every colour and background; Mux fills the current tab with Highlight, which survives.
    const marks = await page
      .locator(nav)
      .filter({ visible: true })
      .first()
      .evaluate((root) =>
        [...root.querySelectorAll('.muxui-tabs__tab')].map((tab) => ({
          current: tab.getAttribute('aria-current') === 'page',
          filled: !/^rgba\(.*,\s*0\)$/.test(getComputedStyle(tab).backgroundColor),
        })),
      );
    expect(
      marks.filter((mark) => mark.current),
      `${variant} has one current tab`,
    ).toHaveLength(1);
    for (const mark of marks) expect(mark.filled, `${variant}: only the current tab is filled`).toBe(mark.current);
    await context.close();
  }
});

test('a long translated fact label leaves room for its value, in both layouts', async ({ browser }) => {
  for (const width of widths) {
    const { context, page } = await open(browser, '/kit/thread-facts', width, 'light');
    // A thread's facts use the rows layout; a copy of it in the inline layout covers the other one.
    await expect(page.locator('dl.pb-facts--rows')).toHaveCount(1);
    const inline = await page.locator('dl.pb-facts--inline').count();
    await page
      .locator('dl.pb-facts')
      .first()
      .evaluate((list, label) => {
        // On its own: an aside's card gives the label column its longest label's width (rail-panel.css).
        list.closest('.pb-panel')!.replaceWith(list);
        list.querySelector('dt')!.textContent = label;
        const inline = list.cloneNode(true) as HTMLElement;
        inline.classList.replace('pb-facts--rows', 'pb-facts--inline');
        list.after(inline);
      }, longLabel);
    await expect(page.locator('dl.pb-facts--inline')).toHaveCount(inline + 1);
    await page.screenshot({ path: join(shots, `long-fact-${width}.png`), fullPage: true });
    expect(await sideways(page)).toBe(0);
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('dl.pb-facts')].slice(0, 2).map((list) => ({
        list: list.getBoundingClientRect(),
        dt: list.querySelector('dt')!.getBoundingClientRect(),
        dd: list.querySelector('dd')!.getBoundingClientRect(),
        /** The heights of the short labels after the long one ("Posted", "Last activity"). */
        short: [...list.querySelectorAll('dt')].slice(1).map((dt) => dt.getBoundingClientRect().height),
      })),
    );
    for (const { list, dt, dd, short } of sizes) {
      // A short label never breaks inside its word: every one is a single line, as tall as the first.
      for (const height of short) expect(height, 'a short label stays on one line').toBeCloseTo(short[0]!, 0);
      expect(dt.right, 'the label stays inside the list').toBeLessThanOrEqual(list.right + 0.5);
      expect(dd.right, 'the value stays inside the list').toBeLessThanOrEqual(list.right + 0.5);
      // The value keeps at least 40% of the list (rows: the label column is at most 40% or 8em, so
      // a narrow card leaves a little less than 60%), or sits below its label (inline).
      expect(dd.width >= list.width * 0.4 || dd.top >= dt.bottom, 'the value keeps its room').toBe(true);
    }
    await context.close();
  }
});

test('each fact’s label sits on its value’s baseline in the rows layout', async ({ browser }) => {
  for (const width of widths) {
    const { context, page } = await open(browser, '/kit/thread-facts', width, 'light');
    const offsets = await page.locator('dl.pb-facts--rows .pb-facts__item').evaluateAll((items) =>
      items.map((item) => {
        // A zero-size inline-block set before a cell's first text sits on that line's baseline. An avatar's initial is
        // decoration, not the value's text.
        const baseline = (cell: Element) => {
          const accept = (node: Node) =>
            node.textContent!.trim() && !node.parentElement!.closest('[aria-hidden="true"]')
              ? NodeFilter.FILTER_ACCEPT
              : NodeFilter.FILTER_SKIP;
          const text = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, { acceptNode: accept }).nextNode()!;
          const probe = document.createElement('span');
          probe.style.cssText = 'display: inline-block; inline-size: 0; block-size: 0';
          text.parentNode!.insertBefore(probe, text);
          const bottom = probe.getBoundingClientRect().bottom;
          probe.remove();
          return bottom;
        };
        return baseline(item.querySelector('dt')!) - baseline(item.querySelector('dd')!);
      }),
    );
    expect(offsets.length, `${width}px has facts in rows`).toBeGreaterThan(0);
    for (const offset of offsets) expect(Math.abs(offset), `${width}px: label and value share a baseline`).toBeLessThan(0.5);
    await context.close();
  }
});

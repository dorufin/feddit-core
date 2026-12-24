import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, type Browser, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The phone's two bars, for layout.spec.ts (Feddit's mark in the top one) and bar-name.serial.spec.ts (the site's name).

/** The phone's bars, measured in the page. */
export const bars = (page: Page) =>
  page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect().toJSON() as DOMRect;
    const top = document.querySelector('.pb-frame-vh')!;
    const name = top.querySelector<HTMLElement>('.pb-bar-brand > .muxui-text');
    return {
      page: document.documentElement.scrollWidth,
      brand: box(top.querySelector('.pb-bar-brand')!),
      finder: box(top.querySelector('a[href="/communities"]')!),
      menu: box(top.querySelector('.muxui-sidebar__mobile-trigger')!),
      nameCut: name ? name.scrollWidth > name.clientWidth : false,
      /** The page's heading where it is in the bar (a feed's, a PageHeader's): cut short, or whole. */
      headingCut: ((heading) => (heading ? heading.scrollWidth > heading.clientWidth : null))(top.querySelector<HTMLElement>('h1')),
      /** How many lines that heading takes; null where the bar has no title showing. */
      headingLines: ((heading) =>
        heading ? Math.round(heading.getBoundingClientRect().height / parseFloat(getComputedStyle(heading).lineHeight)) : null)(
        top.querySelector<HTMLElement>('.pb-vh__title:not([data-quiet]) h1'),
      ),
      ellipsis: name ? getComputedStyle(name).textOverflow : '',
      tabs: [...document.querySelectorAll('.pb-tabbar__tab')].map(box),
    };
  });

/** Everything in both bars fits a phone `width` px wide, in order, on targets of at least 24px. */
export function expectBarsFit(
  { page, brand, finder, menu, headingCut, headingLines, tabs }: Awaited<ReturnType<typeof bars>>,
  width: number,
  at: string,
) {
  expect(page, at).toBe(width);
  // The mark or name, the finder and the menu button in that order, none overlapping, inside the bar.
  expect(brand.right, at).toBeLessThanOrEqual(finder.left);
  expect(finder.right, at).toBeLessThanOrEqual(menu.left);
  expect(menu.right, at).toBeLessThanOrEqual(width);
  for (const target of [brand, finder, menu]) expect(Math.min(target.width, target.height), at).toBeGreaterThanOrEqual(24);
  // The page's title in the bar stays whole on one line; the site's name gives way to it.
  if (headingLines !== null) {
    expect(headingCut, at).toBe(false);
    expect(headingLines, at).toBe(1);
  }
  // Five tabs side by side across the width, each at least a 24px target.
  expect(tabs, at).toHaveLength(5);
  for (const [index, tab] of tabs.entries()) {
    expect(Math.min(tab.width, tab.height), `${at} tab ${index}`).toBeGreaterThanOrEqual(24);
    if (index > 0) expect(tab.left, `${at} tab ${index}`).toBeGreaterThanOrEqual(tabs[index - 1]!.right - 0.5);
  }
  expect(tabs.at(-1)!.right, at).toBeLessThanOrEqual(width + 0.5);
}

/** Bars with the page's title in them (a feed's, the sign-in form's, the directory's, the inbox's) and one without (a missing page's, whose heading is in view). */
export const barPaths = (signedIn: boolean) => [
  '/',
  '/auth/sign-in',
  '/communities',
  '/no-such-page',
  ...(signedIn ? ['/notifications'] : []),
];

export async function signedInPage(browser: Browser): Promise<Page> {
  const { password, people } = JSON.parse(
    execFileSync('node', ['e2e/shell/seed.ts'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as { password: string; people: [string, string] };
  const page = await (await browser.newContext({ viewport: { width: 360, height: 700 } })).newPage();
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${people[0]}`, password);
  await landed(page, '/');
  return page;
}

/** Site names set in the bar on purpose, so the result does not hang on the test host's length: a short one, one as
 *  long as a test instance's host (CI's), and one too long for any phone. */
export const siteNames = { short: 'Feddit', host: 'ci.feddit-core.test', long: 'A community site with a very long name indeed' };

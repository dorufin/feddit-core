import type { Page } from '@playwright/test';

/**
 * The aside as drawn: how far it stands below what is above it (the header, or the site banner), and for each line
 * between two sections the space from the end of the section above to the line and from the line to the start of the one
 * below, both to the lines of text (their line boxes), pictures and filled controls: a ghost button and a link's 24px
 * target are taller than what is seen of them.
 */
export const asidePanel = (page: Page) =>
  page.evaluate(() => {
    const rail = document.querySelector('#pb-main > .pb-rail')!;
    const box = (element: Element) => element.getBoundingClientRect();
    const above = [...document.querySelectorAll('.pb-top, .pb-app__banner')].filter((element) => element.checkVisibility());
    const control = '.muxui-button, .muxui-avatar, img';
    const ghost = '.muxui-button[data-muxui-variant$=ghost]';
    const edges = (section: Element): [number, number] => {
      const boxes = [...section.querySelectorAll('*')]
        .filter(
          (element) =>
            element.checkVisibility() &&
            (element.matches(control) || [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim())) &&
            !element.closest(ghost) &&
            !element.parentElement!.closest('.muxui-button, .muxui-avatar'),
        )
        .map((element) => {
          if (element.matches(control)) return box(element);
          const style = getComputedStyle(element);
          const { top, bottom } = box(element);
          // A block's lines, or a link's, without its padding (the link's target).
          if (!style.display.startsWith('inline') || element.matches('.muxui-link'))
            return { top: top + parseFloat(style.paddingTop), bottom: bottom - parseFloat(style.paddingBottom) };
          // An inline box is shorter or taller than its line: half the difference is on either side.
          const spare = (parseFloat(style.lineHeight) - element.getClientRects()[0]!.height) / 2;
          return { top: top - spare, bottom: bottom + spare };
        });
      return [Math.min(...boxes.map(({ top }) => top)), Math.max(...boxes.map(({ bottom }) => bottom))];
    };
    const sections = [...rail.querySelectorAll('.pb-panel')].filter((section) => section.checkVisibility());
    return {
      gap: box(rail).top - Math.max(...above.map((element) => box(element).bottom)),
      sections: sections.map((section) => section.querySelector('h2')?.textContent ?? section.textContent),
      /** The first section draws no line above it. */
      top: parseFloat(getComputedStyle(sections[0]!).borderBlockStartWidth),
      lines: sections.slice(1).map((section, index) => {
        const line = parseFloat(getComputedStyle(section).borderBlockStartWidth);
        return {
          line,
          above: box(section).top - edges(sections[index]!)[1],
          below: edges(section)[0] - box(section).top - line,
          /** Edge to edge: as wide as the aside. */
          whole: box(section).width === box(rail).width,
        };
      }),
    };
  });

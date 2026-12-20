import { sidebarIconNames } from '@feddit-core/schema/sidebar-icons';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { sidebarIcons } from './icons-sidebar.tsx';

// Every name an admin may save draws its own Lucide icon on the server, and the map holds nothing else.
test('each sidebar icon name draws its Lucide icon, 1em and hidden', () => {
  expect(Object.keys(sidebarIcons).sort()).toEqual([...sidebarIconNames].sort());
  expect(sidebarIconNames.length).toBeGreaterThanOrEqual(90);
  for (const name of sidebarIconNames) {
    const html = renderToStaticMarkup(createElement(sidebarIcons[name], { className: 'muxui-sidebar__nav-icon' }));
    expect(html).toMatch(new RegExp(`^<svg [^>]*class="lucide [^"]*\\blucide-${name}\\b`));
    expect(html).toContain('width="1em"');
    expect(html).toContain('aria-hidden="true"');
  }
});

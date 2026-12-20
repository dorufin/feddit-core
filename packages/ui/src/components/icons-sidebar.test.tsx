import { sidebarIconNames } from '@feddit-core/schema/sidebar-icons';
import { PawPrint } from 'lucide-react';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CircleHelpIcon, HouseIcon } from './icons.tsx';
import { sidebarIconData } from './icons-sidebar-data.ts';
import { sidebarIcons } from './icons-sidebar.tsx';
import { glyphFor } from './sidebar-glyph.tsx';

const html = (component: ComponentType<{ className?: string }>) =>
  renderToStaticMarkup(createElement(component, { className: 'muxui-sidebar__nav-icon' }));

// Every name an admin may save has Lucide's data and draws its own icon, and the map holds nothing else.
test('each sidebar icon name draws its Lucide icon, 1em and hidden', () => {
  expect(Object.keys(sidebarIcons).sort()).toEqual([...sidebarIconNames].sort());
  expect(sidebarIconNames).toHaveLength(100);
  for (const name of sidebarIconNames) {
    expect(html(sidebarIcons[name])).toMatch(new RegExp(`^<svg [^>]*class="lucide [^"]*\\blucide-${name}\\b`));
    expect(html(sidebarIcons[name])).toContain('width="1em"');
    expect(html(sidebarIcons[name])).toContain('aria-hidden="true"');
  }
});

// The shell draws an admin's icon from the data the server sends: the same markup as the icon's own component.
test("an icon drawn from its data is the icon's own component's markup", () => {
  expect(html(glyphFor(sidebarIconData.house))).toBe(html(HouseIcon));
  expect(html(glyphFor(sidebarIconData['circle-help']))).toBe(html(CircleHelpIcon));
  expect(html(glyphFor(sidebarIconData['paw-print']))).toBe(
    renderToStaticMarkup(createElement(PawPrint, { size: '1em', focusable: 'false', className: 'muxui-sidebar__nav-icon' })),
  );
  expect(JSON.parse(JSON.stringify(sidebarIconData['paw-print']))).toEqual(sidebarIconData['paw-print']);
});

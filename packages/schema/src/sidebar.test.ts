import { expect, test } from 'vitest';
import { checkSidebarLayout, sidebarHrefKind } from './sidebar-check.ts';
import { defaultSidebarLayout, mergeSidebarLayout, sidebarFor, type SidebarLayout, type SidebarViewer } from './sidebar.ts';

const visitor: SidebarViewer = { signedIn: false, staff: false, moderates: false };
const reader: SidebarViewer = { signedIn: true, staff: false, moderates: false };
const staff: SidebarViewer = { signedIn: true, staff: true, moderates: true };

const ids = (layout: { top: { id: string }[]; sections: { id: string; items: { id: string }[] }[] }) => ({
  top: layout.top.map(({ id }) => id),
  sections: layout.sections.map(({ id, items }) => [id, items.map((item) => item.id)]),
});

test("no layout is today's sidebar, for each viewer", () => {
  expect(mergeSidebarLayout(null)).toBe(defaultSidebarLayout);
  expect(ids(sidebarFor(null, visitor))).toEqual({
    top: ['home', 'local'],
    sections: [
      ['communities', ['community-list', 'browse']],
      ['site', ['about', 'rules', 'privacy', 'terms', 'instances']],
    ],
  });
  expect(ids(sidebarFor(null, reader)).top).toEqual(['home', 'subscribed', 'local', 'saved']);
  expect(ids(sidebarFor(null, { ...reader, moderates: true })).top).toEqual(['home', 'subscribed', 'local', 'moderating', 'saved']);
  expect(ids(sidebarFor(null, staff)).sections.map(([id]) => id)).toEqual(['moderation', 'communities', 'site']);
});

test('a built-in missing from a stored layout goes in at its default place; unknown and misplaced ones are dropped', () => {
  const stored = {
    v: 1,
    top: [
      { kind: 'builtin', id: 'local' },
      { kind: 'link', id: 'wiki', label: 'Wiki', href: 'https://wiki.example' },
      { kind: 'builtin', id: 'home', label: 'Start' },
      { kind: 'builtin', id: 'about' },
      { kind: 'builtin', id: 'gone' },
    ],
    sections: [
      { kind: 'builtin', id: 'site', items: [{ kind: 'builtin', id: 'terms' }] },
      { kind: 'custom', id: 'involved', label: 'Get involved', items: [{ kind: 'builtin', id: 'saved' }] },
      { kind: 'builtin', id: 'communities', items: [{ kind: 'builtin', id: 'browse' }] },
    ],
  } as unknown as SidebarLayout;
  expect(ids(mergeSidebarLayout(stored))).toEqual({
    // Subscribed follows Home, the built-in before it by default, wherever Home is; Moderation, with no built-in
    // section before it by default, goes first.
    top: ['local', 'wiki', 'home', 'subscribed', 'moderating', 'saved'],
    sections: [
      ['moderation', ['queue']],
      ['site', ['about', 'rules', 'privacy', 'terms', 'instances']],
      ['involved', []],
      ['communities', ['community-list', 'browse']],
    ],
  });
});

test('a viewer sees no hidden row or section, nothing outside its audience, and no empty section', () => {
  const layout: SidebarLayout = {
    v: 1,
    top: [
      { kind: 'builtin', id: 'home', hidden: true },
      { kind: 'divider', id: 'd1' },
      { kind: 'link', id: 'wiki', label: 'Wiki', href: 'https://wiki.example', icon: 'book-open', newTab: true },
      { kind: 'divider', id: 'd2' },
      { kind: 'divider', id: 'd3' },
      { kind: 'link', id: 'mods', label: 'Handbook', href: '/handbook', audience: 'staff' },
      { kind: 'divider', id: 'd4' },
    ],
    sections: [
      {
        kind: 'custom',
        id: 'members',
        label: 'Members',
        audience: 'signed-in',
        items: [{ kind: 'link', id: 'vol', label: 'Volunteer', href: '/v' }],
      },
      { kind: 'custom', id: 'empty', label: 'Empty', items: [{ kind: 'divider', id: 'd5' }] },
      { kind: 'builtin', id: 'site', label: 'Harbour', items: [{ kind: 'builtin', id: 'about', icon: null }] },
      { kind: 'builtin', id: 'communities', hidden: true, items: [] },
    ],
  };
  const seen = sidebarFor(layout, visitor);
  // The dividers at either end and the one after another go; the staff link between them leaves no gap.
  expect(ids(seen)).toEqual({
    top: ['local', 'd1', 'wiki'],
    sections: [['site', ['about', 'rules', 'privacy', 'terms', 'instances']]],
  });
  expect(seen.top[2]).toEqual({ kind: 'link', id: 'wiki', label: 'Wiki', href: 'https://wiki.example', icon: 'book-open', newTab: true });
  expect(seen.sections[0]).toMatchObject({ id: 'site', label: 'Harbour', items: [{ id: 'about', icon: null }, {}, {}, {}, {}] });
  expect(ids(sidebarFor(layout, reader)).sections.map(([id]) => id)).toEqual(['members', 'site']);
  expect(ids(sidebarFor(layout, staff))).toMatchObject({
    top: ['subscribed', 'local', 'moderating', 'saved', 'd1', 'wiki', 'd2', 'mods'],
  });
});

test('a layout is saved only when every rule holds', () => {
  const valid = mergeSidebarLayout(null);
  expect(checkSidebarLayout(valid)).toEqual({ ok: true, layout: valid });
  const withTop = (top: unknown[]) => ({ ...valid, top: [...valid.top, ...top] });
  const refused = (input: unknown) => expect(checkSidebarLayout(input).ok).toBe(false);
  refused({ ...valid, v: 2 });
  refused({ ...valid, extra: true });
  refused(withTop([{ kind: 'builtin', id: 'about' }])); // a site page among the feeds
  refused(withTop([{ kind: 'builtin', id: 'home' }])); // twice
  refused(withTop([{ kind: 'builtin', id: 'nope' }]));
  refused(withTop([{ kind: 'link', id: 'home', label: 'Home', href: '/' }])); // a built-in's id
  refused(withTop([{ kind: 'link', id: 'Big', label: 'X', href: '/' }]));
  refused(withTop([{ kind: 'link', id: 'x', label: ' padded', href: '/' }]));
  refused(withTop([{ kind: 'link', id: 'x', label: 'a'.repeat(41), href: '/' }]));
  refused(withTop([{ kind: 'link', id: 'x', label: 'X', href: '/', icon: 'not-an-icon' }]));
  refused(withTop([{ kind: 'link', id: 'x', label: 'X', href: '/', audience: 'admins' }]));
  refused(withTop([{ kind: 'link', id: 'x', label: 'X', href: 'javascript:alert(1)' }]));
  refused({
    ...valid,
    sections: [...valid.sections, { kind: 'custom', id: 'site2', label: 'S', items: [{ kind: 'builtin', id: 'browse' }] }],
  });
  refused({
    ...valid,
    sections: [...valid.sections, { kind: 'custom', id: 'deep', label: 'S', items: [{ kind: 'custom', id: 'x', label: 'X', items: [] }] }],
  });
  const many = Array.from({ length: 11 }, (_, index) => ({ kind: 'custom', id: `s${index}`, label: 'S', items: [] }));
  refused({ ...valid, sections: [...valid.sections, ...many] });
  refused(withTop(Array.from({ length: 70 }, (_, index) => ({ kind: 'divider', id: `d${index}` }))));
  expect(
    checkSidebarLayout(withTop([{ kind: 'link', id: 'x', label: 'Wiki', href: 'https://wiki.example/a?b#c', icon: 'book-open' }])).ok,
  ).toBe(true);
});

test('an address is a path on this site or an https address, and says which', () => {
  expect(sidebarHrefKind('/c/volunteers')).toBe('internal');
  expect(sidebarHrefKind('/')).toBe('internal');
  expect(sidebarHrefKind('https://wiki.example')).toBe('external');
  for (const href of [
    '',
    'wiki',
    '//evil.example',
    '/\\evil.example',
    'http://wiki.example',
    'javascript:alert(1)',
    'mailto:a@b.c',
    'https://u:p@x.example',
    '/a b',
    `/${'a'.repeat(500)}`,
  ])
    expect(sidebarHrefKind(href)).toBeNull();
});

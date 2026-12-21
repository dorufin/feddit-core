import { checkSidebarLayout } from '@feddit-core/schema/sidebar-check';
import { mergeSidebarLayout, type SidebarLayout } from '@feddit-core/schema/sidebar';
import { expect, test } from 'vitest';
import {
  added,
  addedSection,
  changeCount,
  editedEntry,
  editedSection,
  find,
  moved,
  movedTo,
  placed,
  removed,
  sectionsGroup,
} from './draft.ts';

const base = mergeSidebarLayout(null);
const wiki = { kind: 'link', id: 'wiki', label: 'Wiki', href: 'https://wiki.example' } as const;
const order = (layout: SidebarLayout) => [
  layout.top.map(({ id }) => id),
  ...layout.sections.map(({ id, items }) => `${id}: ${items.map((item) => item.id).join(' ')}`),
];

test('a built-in moves within its group only; an admin row carries on into the next group', () => {
  expect(moved(base, 'home', 'up')).toBeNull();
  expect(moved(base, 'saved', 'down')).toBeNull();
  expect(order(moved(base, 'local', 'up')!)[0]).toEqual(['home', 'local', 'subscribed', 'moderating', 'saved']);
  const withWiki = added(base, wiki, 'top');
  const down = moved(withWiki, 'wiki', 'down')!;
  expect(find(down, 'wiki')).toMatchObject({ kind: 'entry', group: 'moderation', index: 0, size: 2 });
  const back = moved(down, 'wiki', 'up')!;
  expect(find(back, 'wiki')).toMatchObject({ group: 'top', index: 5 });
  // Off the last section's end there is nowhere to go.
  const last = added(base, wiki, 'site');
  expect(moved(last, 'wiki', 'down')).toBeNull();
  expect(checkSidebarLayout(down).ok).toBe(true);
});

test('a section moves among the sections, never above the top items', () => {
  expect(moved(base, 'moderation', 'up')).toBeNull();
  expect(order(moved(base, 'communities', 'up')!).slice(1, 3)).toEqual(['communities: community-list browse', 'moderation: queue']);
  expect(moved(base, 'site', 'down')).toBeNull();
});

test('a drop puts a row at a place in its group, in another group or in an empty section, and a section among the sections', () => {
  const start = added(addedSection(base, { kind: 'custom', id: 'involved', label: 'Get involved', items: [] }), wiki, 'top');
  // The index is the place once the row is out of its old one.
  expect(order(movedTo(start, 'home', 'top', 3)!)[0]).toEqual(['subscribed', 'local', 'moderating', 'home', 'saved', 'wiki']);
  const between = movedTo(start, 'wiki', 'communities', 1)!;
  expect(order(between)[2]).toBe('communities: community-list wiki browse');
  expect(find(between, 'wiki')).toMatchObject({ group: 'communities', index: 1, size: 3 });
  const empty = movedTo(start, 'wiki', 'involved', 0)!;
  expect(find(empty, 'wiki')).toMatchObject({ group: 'involved', index: 0, size: 1 });
  const section = movedTo(start, 'site', sectionsGroup, 0)!;
  expect(order(section).slice(1, 3)).toEqual(['site: about rules privacy terms instances', 'moderation: queue']);
  for (const layout of [between, empty, section]) {
    expect(checkSidebarLayout(layout).ok).toBe(true);
    expect(changeCount(start, layout)).toBe(1);
  }
  // A built-in stays in its group, a section holds no section, and a row is not one.
  expect(movedTo(start, 'home', 'site', 0)).toBeNull();
  expect(movedTo(start, 'site', 'involved', 0)).toBeNull();
  expect(movedTo(start, 'wiki', sectionsGroup, 0)).toBeNull();
});

test('an edit drops emptied fields; Section moves a row to the end of another group; a section goes with its rows', () => {
  const renamed = editedEntry(base, 'home', { label: 'Start', icon: null });
  expect(find(renamed, 'home')).toMatchObject({ entry: { kind: 'builtin', id: 'home', label: 'Start', icon: null } });
  expect(editedEntry(renamed, 'home', { label: undefined, icon: undefined }).top[0]).toEqual({ kind: 'builtin', id: 'home' });
  const section = addedSection(base, { kind: 'custom', id: 'involved', label: 'Get involved', items: [] });
  const moving = placed(added(section, wiki, 'top'), 'wiki', 'involved');
  expect(find(moving, 'wiki')).toMatchObject({ group: 'involved', index: 0 });
  expect(find(editedSection(moving, 'involved', { hidden: true }), 'involved')).toMatchObject({ section: { hidden: true } });
  expect(find(removed(moving, 'involved'), 'wiki')).toBeNull();
});

test('the unsaved count names each row or section changed once, a move counting only the row that moved', () => {
  expect(changeCount(base, base)).toBe(0);
  expect(changeCount(base, moved(base, 'local', 'up')!)).toBe(1);
  expect(changeCount(base, moved(moved(base, 'local', 'up')!, 'local', 'down')!)).toBe(0);
  expect(changeCount(base, moved(base, 'communities', 'up')!)).toBe(1);
  const two = editedEntry(added(base, wiki, 'top'), 'instances', { hidden: true });
  expect(changeCount(base, two)).toBe(2);
  expect(changeCount(two, base)).toBe(2);
  // Moving the added row on is still the one change.
  expect(changeCount(base, moved(added(base, wiki, 'top'), 'wiki', 'down')!)).toBe(1);
});

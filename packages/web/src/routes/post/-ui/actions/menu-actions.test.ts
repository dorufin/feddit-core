import { expect, test } from 'vitest';
import type { ContentActionProps } from '../../../-actions/props.ts';
import { withheldAuthor } from '../../-withheld.ts';
import { postMenuActions, sourceOf } from './menu-actions.ts';

// Which of Save, Report, Block, Edit and Delete the post's More menu holds (and its forms without scripts), in order.

const person = (id: string) => ({ id, apId: '', kind: 'Person' as const, name: id, displayName: null, local: true, handle: id });
const viewer = '00000000-0000-7000-8000-000000000001';
const author = '00000000-0000-7000-8000-000000000002';
const props = (over: Partial<ContentActionProps> = {}): ContentActionProps => ({
  target: { kind: 'post', id: '00000000-0000-7000-8000-000000000010' },
  author: person(author),
  community: { ...person('00000000-0000-7000-8000-000000000003'), kind: 'Group' },
  removed: false,
  deleted: false,
  viewer: { actorId: viewer, moderator: false, admin: false },
  back: '/post/00000000-0000-7000-8000-000000000010',
  ...over,
});

test('someone else’s post: Save, Report and Block, in that order', () => {
  expect(postMenuActions({ saved: false }, props(), false)).toEqual(['save', 'report', 'block']);
});

test('one’s own post: Save, then Edit and Delete', () => {
  expect(postMenuActions({ saved: true }, props({ author: person(viewer) }), false)).toEqual(['save', 'edit', 'delete']);
});

test('one’s own deleted or removed post: no Edit or Delete', () => {
  expect(postMenuActions({ saved: true }, props({ author: person(viewer), deleted: true }), true)).toEqual(['save']);
  expect(postMenuActions({ saved: false }, props({ author: person(viewer), removed: true }), true)).toEqual([]);
});

test('a withheld post: Unsave only if it was saved, and nothing to report or block', () => {
  const deleted = props({ deleted: true, author: withheldAuthor });
  expect(postMenuActions({ saved: true }, deleted, true)).toEqual(['save']);
  expect(postMenuActions({ saved: false }, deleted, true)).toEqual([]);
});

test('a removed post a moderator still sees: Save and Block, but no Report', () => {
  expect(postMenuActions({ saved: false }, props({ removed: true }), false)).toEqual(['save', 'block']);
});

test('Open at source: a shown post whose author is on another server, at its web address there', () => {
  const apId = 'https://lemmy.test/post/7';
  const remote = { ...person(author), local: false };
  expect(sourceOf({ apId, author: remote }, false)).toBe(apId);
  expect(sourceOf({ apId, author: person(author) }, false)).toBeNull();
  expect(sourceOf({ apId, author: remote }, true)).toBeNull();
  expect(sourceOf({ apId: '', author: withheldAuthor }, false)).toBeNull();
  expect(sourceOf({ apId: 'javascript:alert(1)', author: remote }, false)).toBeNull();
});

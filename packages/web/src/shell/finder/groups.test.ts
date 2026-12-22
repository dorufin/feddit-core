import type { ActorRef } from '@feddit-core/schema/views';
import { expect, test } from 'vitest';
import { finderGroups, matches } from './groups.ts';

const actor = (name: string, host: string | null, displayName: string | null = null): ActorRef => ({
  id: `id-${name}`,
  apId: `https://${host ?? 'here.example'}/c/${name}`,
  kind: 'Group',
  name,
  displayName,
  local: host === null,
  handle: host === null ? name : `${name}@${host}`,
});

const tea = actor('tea', null, 'Tea Rooms');
const kettles = actor('kettles', 'brew.example', 'Kettles');
const teapots = actor('teapots', 'brew.example');
const cups = actor('cups', null);
/** As the server answers (load.ts): the initial and the signed picture made, the stored address left behind. */
const found = <F extends 'none' | 'pending' | 'accepted'>(community: ActorRef, follow: F, iconSrc: string | null = null) => ({
  actor: community,
  follow,
  initial: community.name[0]!.toUpperCase(),
  iconSrc,
});

test('a community answers by name, display name or handle with its host, in any case, accents and a "!" aside', () => {
  expect(matches(tea, 'ROOMS')).toBe(true);
  expect(matches(kettles, '!kettles@brew')).toBe(true);
  expect(matches(kettles, 'brew.example')).toBe(true);
  expect(matches(actor('cafe', null, 'Café'), 'cafe')).toBe(true);
  expect(matches(tea, 'kettle')).toBe(false);
  expect(matches(tea, '  ')).toBe(true);
});

test('Joined holds the viewer’s own communities the server listed, by name; the rest keep the directory’s order', () => {
  const groups = finderGroups({
    followed: [found(tea, 'accepted', '/media/proxy/tea'), found(kettles, 'pending')],
    found: [found(teapots, 'none', '/media/proxy/teapots'), found(kettles, 'pending'), found(cups, 'none')],
    query: '',
  });
  expect(groups.joined.map(({ actor: { name }, pending }) => [name, pending])).toEqual([
    ['kettles', true],
    ['tea', false],
  ]);
  expect(groups.others.map(({ actor: { name } }) => name)).toEqual(['teapots', 'cups']);
  // Each row keeps its picture and initial.
  expect([...groups.joined, ...groups.others].map(({ initial, iconSrc }) => [initial, iconSrc])).toEqual([
    ['K', null],
    ['T', '/media/proxy/tea'],
    ['T', '/media/proxy/teapots'],
    ['C', null],
  ]);
});

test('one of the viewer’s own that the server left out of their list is not drawn from the directory’s answer either', () => {
  // The directory still lists a community the viewer blocked, with their follow (its reader leaves personal blocks to its callers).
  const groups = finderGroups({
    followed: [],
    found: [found(tea, 'accepted'), found(cups, 'none')],
    query: '',
  });
  expect(groups.joined).toEqual([]);
  expect(groups.others.map(({ actor: { name } }) => name)).toEqual(['cups']);
});

test('one of the viewer’s own the text does not match is left out, and none shows twice', () => {
  const groups = finderGroups({
    followed: [found(tea, 'accepted'), found(kettles, 'accepted')],
    found: [found(kettles, 'accepted')],
    query: 'kett',
  });
  expect(groups.joined.map(({ actor: { name } }) => name)).toEqual(['kettles']);
  expect(groups.others).toEqual([]);
});

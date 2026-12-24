import { expect, test } from 'vitest';
import { alternateLinks, liveApId } from './-alternate.ts';

// What the pages of a post and of a comment point servers to.

const apId = 'https://other.test/post/9';
const linkOf = (state: { deleted?: boolean; removed?: boolean }) =>
  alternateLinks(liveApId({ apId, deleted: false, removed: false, ...state }));

test('a live post or comment has a link to its own id, on its own server', () => {
  expect(linkOf({})).toEqual([{ rel: 'alternate', type: 'application/activity+json', href: apId }]);
});

test('a deleted or removed one has none, though staff are sent its id; nor has a page that shows no post', () => {
  expect(linkOf({ deleted: true })).toEqual([]);
  expect(linkOf({ removed: true })).toEqual([]);
  expect(alternateLinks(undefined)).toEqual([]);
});

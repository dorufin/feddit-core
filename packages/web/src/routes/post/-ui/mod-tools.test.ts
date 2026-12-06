import type { ActorRef } from '@feddit-core/schema/views';
import { expect, test } from 'vitest';
import type { ContentActionProps } from '../../-actions/props.ts';
import { postModTools } from './mod-tools.tsx';

const actor = (id: string, kind: ActorRef['kind'] = 'Person') => ({ id, kind, handle: id, displayName: null }) as ActorRef;
const props = (change: Partial<ContentActionProps> = {}, viewer: Partial<ContentActionProps['viewer']> = {}): ContentActionProps => ({
  target: { kind: 'post', id: 'p1' },
  author: actor('author'),
  community: actor('room', 'Group'),
  removed: false,
  deleted: false,
  viewer: { actorId: 'mod', moderator: true, admin: false, ...viewer },
  back: '/post/p1',
  ...change,
});

test('the aside’s tools follow the in-post panels’ rules', () => {
  expect(postModTools(null)).toBeNull();
  expect(postModTools(props({}, { moderator: false }))).toBeNull();
  expect(postModTools(props({}, { moderator: false, admin: true }))).toEqual({ content: 'remove', ban: true });
  expect(postModTools(props({ removed: true }))).toEqual({ content: 'restore', ban: true });
  // A deleted post keeps only the ban; one's own post, or a group's, only the removal.
  expect(postModTools(props({ deleted: true }))).toEqual({ content: null, ban: true });
  expect(postModTools(props({ author: actor('mod') }))).toEqual({ content: 'remove', ban: false });
  expect(postModTools(props({ author: actor('bot', 'Group') }))).toEqual({ content: 'remove', ban: false });
  expect(postModTools(props({ deleted: true, author: actor('mod') }))).toBeNull();
});

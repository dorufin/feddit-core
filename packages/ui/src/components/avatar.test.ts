import { expect, test } from 'vitest';
import { avatarKey } from './avatar.tsx';

test('an avatar keeps one colour key whatever the case, and a person and a community differ', () => {
  expect(avatarKey('@', 'Solveig@Fjordnet.example')).toBe('@solveig@fjordnet.example');
  expect(avatarKey('@', 'Juno')).toBe(avatarKey('@', 'juno'));
  expect(avatarKey('!', 'juno')).not.toBe(avatarKey('@', 'juno'));
});

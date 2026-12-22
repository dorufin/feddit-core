import { expect, test } from 'vitest';
import { checkSettings } from './check.ts';

test('every key a patch would be refused for is named, in order, beside the good ones as stored', () => {
  expect(
    checkSettings({
      'site.name': ' Feddit ',
      'posting.wait_minutes': 61,
      'modlog.trusted_instances': [' Lemmy.World ', 'lemmy.world'],
      'registration.disallowed_names': ['mayor', 'town crier'],
      'contact.email': 'hello@operator',
    }),
  ).toEqual({
    entries: [
      ['modlog.trusted_instances', ['lemmy.world']],
      ['site.name', 'Feddit'],
    ],
    invalid: ['contact.email', 'posting.wait_minutes', 'registration.disallowed_names'],
  });
  expect(checkSettings({ 'modlog.trusted_instances': ['https://lemmy.world'] }).invalid).toEqual(['modlog.trusted_instances']);
  expect(checkSettings({ 'site.name': 'a\u0000b' }).invalid).toEqual(['site.name']);
});

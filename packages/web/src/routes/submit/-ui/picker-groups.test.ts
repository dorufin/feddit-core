import { expect, test } from 'vitest';
import type { PickerCommunity } from '../-types.ts';
import { pickerGroups } from './picker-groups.ts';

const community = (handle: string, name = handle): PickerCommunity => ({
  id: handle,
  handle,
  name,
  initial: 'X',
  subscribers: 1,
  closed: null,
});
const ids = (groups: ReturnType<typeof pickerGroups>) => [groups.joined, groups.others].map((some) => some.map(({ id }) => id));

test('joined first (the sidebar’s communities, local or remote), then the rest, one looked up for the form among them', () => {
  const list = [community('a'), community('b'), community('r@far.example'), community('lab@far.example')];
  expect(ids(pickerGroups(list, new Set(['b', 'r@far.example'])))).toEqual([
    ['b', 'r@far.example'],
    ['a', 'lab@far.example'],
  ]);
});

test('a search finds a name or a handle, whatever the case, accents, spaces or a leading "!"', () => {
  const list = [community('cafe', 'Repair Café'), community('tea@pots.example', 'Tea')];
  for (const query of ['REPAIR cafe', 'repaircafé', '!cafe'])
    expect(ids(pickerGroups(list, new Set(), query)), query).toEqual([[], ['cafe']]);
  expect(ids(pickerGroups(list, new Set(), '!tea@pots'))).toEqual([[], ['tea@pots.example']]);
  expect(ids(pickerGroups(list, new Set(), 'nothing like it'))).toEqual([[], []]);
});

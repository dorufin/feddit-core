import { expect, test } from 'vitest';
import { customPageChange, revisionsShown } from './-custom-page.ts';

// A custom page's modlog row: everyone who sees it learns which page; only an admin gets the code.

const [before, after] = ['019a0000-0000-7000-8000-0000000000a1', '019a0000-0000-7000-8000-0000000000a2'];
const row = (change: { before: string | null; after: string | null }) => ({
  details: { customPage: { id: '019a0000-0000-7000-8000-0000000000aa', title: 'Events', address: 'events', ...change } },
});
const code = new Map([
  [before, '<p>old</p>'],
  [after, '<p>new</p>'],
]);
const named = { title: 'Events', address: 'events' };

test('the row names its page for anyone; the code goes to an admin, on the entry alone', () => {
  const published = row({ before, after });
  for (const single of [true, false]) {
    expect(revisionsShown(published, { admin: false, single })).toEqual([]);
    expect(customPageChange(published, { admin: false, single }, code)).toEqual(named);
  }
  expect(revisionsShown(published, { admin: true, single: false })).toEqual([]);
  expect(customPageChange(published, { admin: true, single: false }, new Map())).toEqual({ ...named, changes: 'entry' });
  expect(revisionsShown(published, { admin: true, single: true })).toEqual([before, after]);
  expect(customPageChange(published, { admin: true, single: true }, code)).toEqual({
    ...named,
    changes: { before: '<p>old</p>', after: '<p>new</p>' },
  });
});

test('a page taken off has nothing after; a draft nobody saw has no code to show; other rows are not a page', () => {
  const admin = { admin: true, single: true };
  expect(customPageChange(row({ before, after: null }), admin, code)).toMatchObject({ changes: { before: '<p>old</p>', after: '' } });
  expect(customPageChange(row({ before: null, after: null }), admin, code)).toEqual(named);
  expect(customPageChange({ details: {} }, admin, code)).toBeUndefined();
});

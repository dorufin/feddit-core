import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  deleteDraft,
  forgetDraft,
  listDrafts,
  openDraft,
  saveDraft,
  stillHeld,
  takeOverOldDrafts,
  takeReopened,
  type DraftPost,
} from './drafts.ts';

// A Storage with the parts the module uses; the tests run in Node, which has none.
function fakeStorage() {
  const items = new Map<string, string>();
  return {
    items,
    get length() {
      return items.size;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => void items.set(name, value),
    removeItem: (name: string) => void items.delete(name),
  };
}

let storage: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  storage = fakeStorage();
  vi.stubGlobal('localStorage', storage);
  vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z') });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const tea = { id: 'c-tea', name: 'Tea' };
const post = (extra: Partial<DraftPost> = {}): DraftPost => ({
  community: tea,
  title: 'Mine',
  url: '',
  body: 'words',
  nsfw: false,
  ...extra,
});
const later = () => vi.advanceTimersByTime(60_000);
const titles = (actorId: string) => listDrafts(actorId).map(({ title }) => title);

test('several drafts for one community are each their own, newest first, with when they were saved', () => {
  saveDraft('ann', post({ title: 'First' }));
  later();
  saveDraft('ann', post({ title: 'Second' }));
  expect(titles('ann')).toEqual(['Second', 'First']);
  expect(listDrafts('ann')[1]).toMatchObject({ community: tea, savedAt: '2026-12-24T10:00:00.000Z' });
});

test('another person in the same browser sees none of them, and deletes none', () => {
  const held = saveDraft('ann', post())!;
  expect(listDrafts('bob')).toEqual([]);
  expect(openDraft('bob', held.id)).toBeNull();
  deleteDraft('bob', held.id);
  expect(titles('ann')).toEqual(['Mine']);
});

test('saving again writes over the form’s own draft, and never over one another tab has changed since', () => {
  const held = saveDraft('ann', post())!;
  const again = saveDraft('ann', post({ title: 'Edited' }), { over: held })!;
  expect([again.id, titles('ann')]).toEqual([held.id, ['Edited']]);
  // The other tab opened it before that and saves its own words: both are kept.
  later();
  saveDraft('ann', post({ title: 'From the other tab' }), { over: held });
  expect(titles('ann')).toEqual(['From the other tab', 'Edited']);
  // Its own posting then removes nothing but its own.
  forgetDraft('ann', held);
  expect(titles('ann')).toEqual(['From the other tab', 'Edited']);
  expect(stillHeld('ann', again)).toBe(true);
  forgetDraft('ann', again);
  expect(titles('ann')).toEqual(['From the other tab']);
});

test('the same words kept twice are one draft', () => {
  saveDraft('ann', post());
  later();
  saveDraft('ann', post());
  expect(listDrafts('ann').map(({ savedAt }) => savedAt)).toEqual(['2026-12-24T10:01:00.000Z']);
});

test('what Browse left opens once, and stays in the list after', () => {
  saveDraft('ann', post({ title: 'Saved' }));
  saveDraft('ann', post({ title: 'Carried', community: null }), { reopen: true });
  const opened = takeReopened('ann')!;
  expect(opened.draft).toMatchObject({ title: 'Carried', community: null });
  expect(opened.draft).not.toHaveProperty('reopen');
  expect(stillHeld('ann', opened.held)).toBe(true);
  expect(takeReopened('ann')).toBeNull();
  expect(titles('ann').toSorted()).toEqual(['Carried', 'Saved']);
});

const old = (title: string, extra: object = {}) => JSON.stringify({ type: 'text', title, url: '', body: 'b', nsfw: false, ...extra });

test('drafts from before the list are taken over, once, and only this person’s', () => {
  storage.setItem('feddit-core.draft:ann:c-tea', old('For tea'));
  storage.setItem('feddit-core.draft:ann:c-far', old('For one not listed', { type: 'link', url: 'https://a.test/x', nsfw: true }));
  storage.setItem('feddit-core.draft:ann:none', old('For none', { url: 'https://left.test/' }));
  storage.setItem('feddit-core.draft:ann:carried', old('Carried'));
  storage.setItem('feddit-core.draft:bob:c-tea', old('Bob’s'));
  storage.setItem('feddit-core.draft.c-tea', old('Nobody’s'));
  storage.setItem('unrelated', 'kept');
  const nameOf = (id: string) => (id === 'c-tea' ? 'Tea' : null);
  takeOverOldDrafts('ann', nameOf);
  takeOverOldDrafts('ann', nameOf);
  const taken = new Map(listDrafts('ann').map((draft) => [draft.title, draft]));
  expect(taken.size).toBe(4);
  expect(taken.get('For tea')).toMatchObject({ community: tea, body: 'b', savedAt: null });
  expect(taken.get('For one not listed')).toMatchObject({ community: { id: 'c-far', name: null }, url: 'https://a.test/x', nsfw: true });
  // The address was not part of a text post, so it does not turn this one into a link.
  expect(taken.get('For none')).toMatchObject({ community: null, url: '' });
  expect(takeReopened('ann')?.draft.title).toBe('Carried');
  expect(storage.items.has('feddit-core.draft:bob:c-tea')).toBe(true);
  expect([...storage.items.keys()].filter((name) => /draft:ann:(?!draft-)|draft\./.test(name))).toEqual([]);
  expect(storage.items.get('unrelated')).toBe('kept');
});

test('an old draft stays where it is when the browser would not keep the new one', () => {
  storage.setItem('feddit-core.draft:ann:c-tea', old('For tea'));
  vi.stubGlobal('localStorage', {
    ...storage,
    length: storage.length,
    setItem: () => {
      throw new Error('full');
    },
  });
  takeOverOldDrafts('ann', () => null);
  expect(storage.items.has('feddit-core.draft:ann:c-tea')).toBe(true);
});

test('blocked storage reads as no drafts, refuses to keep one and throws nothing', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', {
    get length(): number {
      return blocked();
    },
    key: blocked,
    getItem: blocked,
    setItem: blocked,
    removeItem: blocked,
  });
  expect(listDrafts('ann')).toEqual([]);
  expect(saveDraft('ann', post())).toBeNull();
  expect(takeReopened('ann')).toBeNull();
  expect(() => (deleteDraft('ann', 'x'), takeOverOldDrafts('ann', () => null))).not.toThrow();
});

test('a stored value that is not a draft is not listed', () => {
  storage.setItem('feddit-core.draft:ann:draft-x', '{"title":1}');
  storage.setItem('feddit-core.draft:ann:draft-y', 'not json');
  expect(listDrafts('ann')).toEqual([]);
});

import { describe, expect, test } from 'vitest';
import { feedCache, subjectKey } from './cache.ts';

// The feed documents a process keeps: one key per subject however its address is spelled, each
// document for its lifetime, and never more than the size bound in all.

describe('subjectKey', () => {
  const key = (kind: 'community' | 'person', handle: string) => subjectKey({ kind, handle }, 'Feddit.test');

  test('Home and Local are themselves', () => {
    expect(subjectKey({ kind: 'home' }, 'feddit.test')).toBe('home');
    expect(subjectKey({ kind: 'local' }, 'feddit.test')).toBe('local');
  });

  test("a community's name and host in any case, and its local host, are one key", () => {
    for (const handle of ['news', 'NEWS', 'news@feddit.test', 'News@FEDDIT.TEST'])
      expect(key('community', handle), handle).toBe('community:news');
    expect(key('community', 'Tech@Lemmy.Test')).toBe('community:tech@lemmy.test');
    // findCommunityId reads no leading @, so it is no other form of `news`; nor is a remote handle with the local host after it.
    expect(key('community', 'tech@lemmy.test@feddit.test')).not.toBe('community:tech@lemmy.test');
    expect(key('community', '@news')).not.toBe('community:news');
  });

  test("a local person's name in any case, with or without @ or the local host; a remote name keeps its case", () => {
    for (const handle of ['juniper', '@Juniper', 'JUNIPER@feddit.test']) expect(key('person', handle), handle).toBe('person:juniper');
    expect(key('person', '@Pell@Quay.Example')).toBe('person:Pell@quay.example');
    expect(key('person', 'pell@quay.example')).not.toBe(key('person', 'Pell@quay.example'));
  });
});

describe('feedCache', () => {
  const feed = (xml: string) => ({ xml, etag: `W/"${xml}"` });

  test('keeps a document for its lifetime only', () => {
    let clock = 0;
    const cache = feedCache({ lifetimeMs: 60_000, maxCharacters: 100, now: () => clock });
    cache.set('home', feed('a'));
    clock = 59_999;
    expect(cache.get('home')).toEqual(feed('a'));
    clock = 60_000;
    expect(cache.get('home')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  test('past its size, forgets the oldest first, and never keeps a document larger than the whole', () => {
    const cache = feedCache({ lifetimeMs: 60_000, maxCharacters: 10, now: () => 0 });
    cache.set('a', feed('1234'));
    cache.set('b', feed('1234'));
    cache.set('a', feed('12'));
    cache.set('c', feed('12345'));
    expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([feed('12'), undefined, feed('12345')]);
    cache.set('d', feed('12345678901'));
    expect(cache.get('d')).toBeUndefined();
  });

  test('a lifetime of 0 keeps nothing', () => {
    const cache = feedCache({ lifetimeMs: 0, maxCharacters: 100 });
    cache.set('home', feed('a'));
    expect(cache.get('home')).toBeUndefined();
  });
});

import { describe, expect, test } from 'vitest';
import { actorLink } from './client.ts';

const person = 'https://lemmy.test/u/garden';
const community = 'https://lemmy.test/c/garden';

/** One actor's links as Lemmy writes them: null for whatever a link does not have. */
const page = (href: string) => ({ rel: 'http://webfinger.net/rel/profile-page', type: 'text/html', href, template: null });
const self = (href: string, kind: string) => ({
  rel: 'self',
  type: 'application/activity+json',
  href,
  template: null,
  properties: { 'https://www.w3.org/ns/activitystreams#type': kind },
});
const subscribe = {
  rel: 'http://ostatus.org/schema/1.0/subscribe',
  type: null,
  href: null,
  template: 'https://lemmy.test/activitypub/externalInteraction?uri={uri}',
};
const answer = (...links: unknown[]) => ({ subject: 'acct:garden@lemmy.test', links });

describe('the actor a WebFinger answer names', () => {
  test('is found beside a remote-follow link whose type and href are null', () => {
    const jrd = answer(page(person), self(person, 'Person'), subscribe);
    expect(actorLink(jrd, 'Person')).toBe(person);
    expect(actorLink(jrd, null)).toBe(person);
  });

  test('is the one the sigil asks for when a person and a community share the name, and the first without a sigil', () => {
    const jrd = answer(page(person), self(person, 'Person'), subscribe, page(community), self(community, 'Group'));
    expect(actorLink(jrd, 'Group')).toBe(community);
    expect(actorLink(jrd, 'Person')).toBe(person);
    expect(actorLink(jrd, null)).toBe(person);
  });

  test('is found among links that cannot be read, and a null property list is none', () => {
    const unreadable = [null, 'self', { rel: 7 }, self('not a url', 'Group'), { ...self(person, 'Group'), href: null }];
    expect(actorLink(answer(...unreadable, self(community, 'Group')), 'Group')).toBe(community);
    expect(actorLink(answer({ ...self(community, 'Group'), properties: null }), 'Group')).toBe(community);
    expect(actorLink(answer(...unreadable, subscribe), 'Group')).toBeNull();
    expect(actorLink({ links: null }, 'Group')).toBeNull();
  });
});

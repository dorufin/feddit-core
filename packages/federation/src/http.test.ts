import { beforeEach, describe, expect, test, vi } from 'vitest';
import { truncateAll } from '@feddit-core/core/testing/db';
import { seedActor } from '@feddit-core/core/testing/seed';
import { posts } from '@feddit-core/core/db/tables/content';
import { writer } from '@feddit-core/core/db/write';
import { seedComment, seedCommunityRemoval, seedPost } from '@feddit-core/core/testing/seed-az';
import { rsaKeys, seedLocalInstance, seedSigningKey } from '@feddit-core/core/testing/seed-fed-a';
import { seedInstance } from '@feddit-core/core/testing/seed';
import { eq } from 'drizzle-orm';
import { lookupBudgets, resetKeyFetchBudget, takeKeyLookup } from './inbound/throttle.ts';
import { signDelivery } from './signing/sign.ts';
import { handleFederationRequest, isFederationRequest, negotiatesByAccept, prefersActivityJson, type FederationContext } from './http.ts';

const request = (path: string, accept?: string) => new Request(`https://feddit.test${path}`, { headers: accept ? { accept } : {} });
const activity = 'application/activity+json';
const browser = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

describe('federation routing', () => {
  test.each([
    '/ap/posts/1',
    '/.well-known/webfinger',
    '/.well-known/nodeinfo',
    '/nodeinfo/2.1',
    '/inbox',
    '/outbox',
    '/u/avery/inbox',
    '/c/announcements/outbox',
    '/u/feddit-admin/followers',
    '/c/announcements/featured',
    '/c/announcements/moderators',
    '/actor/inbox',
    '/actor/outbox',
  ])('%s always goes to federation', (path) => {
    expect(isFederationRequest(request(path, browser))).toBe(true);
  });

  test.each(['/', '/actor', '/u/avery', '/c/announcements', '/post/1', '/post/1/comments/2'])(
    '%s goes to federation only when ActivityPub is asked for',
    (path) => {
      expect(isFederationRequest(request(path, activity))).toBe(true);
      expect(isFederationRequest(request(path, 'application/ld+json; profile="https://www.w3.org/ns/activitystreams"'))).toBe(true);
      expect(isFederationRequest(request(path, browser))).toBe(false);
      expect(isFederationRequest(request(path))).toBe(false);
    },
  );

  test.each(['/healthz', '/post/1/comments', '/post/1/visit', '/u/avery/posts', '/c', '/apx', '/.well-known/host-meta'])(
    '%s stays with the UI',
    (path) => {
      expect(isFederationRequest(request(path, activity))).toBe(false);
    },
  );

  test('an answer varies by Accept on the pages and the ids that have one, and on nothing else', () => {
    for (const path of ['/', '/u/avery', '/post/1', '/post/1/comments/2', '/ap/post/1', '/ap/comment/1', '/ap/u.avery', '/ap/c.news'])
      expect(negotiatesByAccept(path), path).toBe(true);
    for (const path of ['/ap/activity/1', '/ap/c.news/outbox', '/ap/u.avery/inbox', '/inbox', '/post/1/visit'])
      expect(negotiatesByAccept(path), path).toBe(false);
  });

  test('Accept quality values decide', () => {
    expect(prefersActivityJson(`${activity};q=0`)).toBe(false);
    expect(prefersActivityJson(`text/html, ${activity};q=0.5`)).toBe(false);
    expect(prefersActivityJson(`text/html;q=0.5, ${activity}`)).toBe(true);
    expect(prefersActivityJson('*/*')).toBe(false);
  });
});

describe('answering federation requests', () => {
  const origin = 'https://fed-a.test';
  const ask = (path: string, init: RequestInit = {}) => handleFederationRequest(new Request(`${origin}${path}`, init));

  let community: { id: string };
  let here: Awaited<ReturnType<typeof seedLocalInstance>>['instance'];
  let alice: Awaited<ReturnType<typeof seedActor>>;
  beforeEach(async () => {
    await truncateAll();
    const { instance } = await seedLocalInstance('fed-a.test');
    here = instance;
    alice = await seedActor(instance, 'Person', 'alice');
    await seedSigningKey(alice);
    const news = await seedActor(instance, 'Group', 'news', { followersUrl: `${origin}/ap/c.news/followers` });
    community = news;
    await seedPost(instance, news, alice);
  });

  test.each([
    ['/', 'private'],
    ['/u/alice', 'private'],
    ['/c/news', 'private'],
    ['/ap/u.alice', 'private'],
    ['/ap/c.news/followers', 'public'],
  ])(
    '%s answers ActivityPub JSON with a cache lifetime, %s: a shared cache holds only what is the same to everyone',
    async (path, scope) => {
      const response = (await ask(path, { headers: { accept: activity } }))!;
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('application/activity+json; charset=utf-8');
      expect(response.headers.get('cache-control')).toBe(`${scope}, max-age=60`);
      expect(await response.json()).toHaveProperty('type');
    },
  );

  describe('the id of something of ours, in a browser', () => {
    const open = async (path: string, accept: string | undefined = browser, method = 'GET') => {
      const response = (await ask(path, { method, headers: accept ? { accept } : {} }))!;
      return [response.status, response.headers.get('location')];
    };

    test('goes to its page, a deleted post and a removed community too: the page says what it may', async () => {
      const post = await seedPost(here, community, alice);
      const comment = await seedComment(here, post, alice);
      expect(await open(`/ap/post/${post.id}`)).toEqual([303, `/post/${post.id}`]);
      expect(await open(`/ap/post/${post.id}`, browser, 'HEAD')).toEqual([303, `/post/${post.id}`]);
      expect(await open(`/ap/comment/${comment.id}`)).toEqual([303, `/post/${post.id}/comments/${comment.id}`]);
      expect(await open('/ap/u.alice')).toEqual([303, '/u/alice']);
      expect(await open('/ap/c.news')).toEqual([303, '/c/news']);
      await writer().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, post.id));
      await seedCommunityRemoval(community);
      expect(await open(`/ap/post/${post.id}`)).toEqual([303, `/post/${post.id}`]);
      expect(await open('/ap/c.news')).toEqual([303, '/c/news']);
      expect((await ask('/ap/c.news', { headers: { accept: browser } }))!.headers.get('cache-control')).toBe('no-store');
    });

    test('is the document to everyone else, a 404 when we hold none, and never a page for a collection, an activity or a write', async () => {
      const post = await seedPost(here, community, alice);
      const mastodon = 'application/activity+json, application/ld+json, text/html;q=0.1';
      for (const accept of [activity, '*/*', undefined, mastodon, 'application/json, */*;q=0.5'])
        expect((await ask(`/ap/post/${post.id}`, { headers: accept ? { accept } : {} }))?.status, accept).toBe(200);
      expect(await open('/ap/post/0190b7a8-0000-7000-8000-000000000001')).toEqual([404, null]);
      expect(await open('/ap/u.nobody')).toEqual([404, null]);
      expect(await open('/ap/c.news/followers')).toEqual([200, null]);
      expect(await open('/ap/activity/0190b7a8-0000-7000-8000-000000000001')).toEqual([404, null]);
      expect(await open(`/ap/post/${post.id}`, browser, 'POST')).toEqual([405, null]);
    });
  });

  describe('the page of a post or a comment, asked for as ActivityPub', () => {
    const fetchPage = (path: string) => ask(path, { headers: { accept: activity } });
    const same = async (page: string, id: string) => {
      const [asked, own] = [(await fetchPage(page))!, (await ask(id))!];
      expect([asked.status, await asked.text()], page).toEqual([own.status, await own.text()]);
      return asked.status;
    };

    test('of ours is what its id serves: the document, a Tombstone once it is gone, 404 while its community is removed', async () => {
      const post = await seedPost(here, community, alice, { title: 'Hello' });
      const comment = await seedComment(here, post, alice);
      const [postPage, commentPage] = [`/post/${post.id}`, `/post/${post.id}/comments/${comment.id}`];
      expect(await same(postPage, `/ap/post/${post.id}`)).toBe(200);
      expect(await same(commentPage, `/ap/comment/${comment.id}`)).toBe(200);
      await writer().update(posts).set({ deletedAt: new Date() }).where(eq(posts.id, post.id));
      expect(await same(postPage, `/ap/post/${post.id}`)).toBe(410);
      expect(await same(commentPage, `/ap/comment/${comment.id}`)).toBe(410);
      await writer().update(posts).set({ deletedAt: null }).where(eq(posts.id, post.id));
      await seedCommunityRemoval(community);
      expect(await same(postPage, `/ap/post/${post.id}`)).toBe(404);
      expect(await same(commentPage, `/ap/comment/${comment.id}`)).toBe(404);
    });

    test('of one from elsewhere is its id there, and nothing once it is not shown here', async () => {
      const peer = await seedInstance('peer.test', false);
      const bob = await seedActor(peer, 'Person', 'bob');
      const post = await seedPost(peer, community, bob);
      const comment = await seedComment(peer, post, bob);
      for (const [page, apId] of [
        [`/post/${post.id}`, post.apId],
        [`/post/${post.id}/comments/${comment.id}`, comment.apId],
      ] as const) {
        const response = (await fetchPage(page))!;
        expect([response.status, response.headers.get('location'), response.headers.get('cache-control')]).toEqual([303, apId, 'no-store']);
      }
      await writer().update(posts).set({ removedAt: new Date() }).where(eq(posts.id, post.id));
      for (const page of [`/post/${post.id}`, `/post/${post.id}/comments/${comment.id}`]) {
        const response = (await fetchPage(page))!;
        expect([response.status, response.headers.get('location')]).toEqual([404, null]);
      }
    });

    test('that does not exist is left to the UI: an unknown id, one that is no id, a comment on another post', async () => {
      const [post, other] = [await seedPost(here, community, alice), await seedPost(here, community, alice)];
      const comment = await seedComment(here, post, alice);
      for (const page of [
        '/post/0190b7a8-0000-7000-8000-000000000001',
        '/post/nothing',
        `/post/${other.id}/comments/${comment.id}`,
        `/post/${post.id}/comments/x`,
      ])
        expect(await fetchPage(page), page).toBeNull();
    });
  });

  test('a page path with no actor behind it is declined, so the UI renders its own not-found page; a path of ours is a 404', async () => {
    expect(await ask('/u/nobody', { headers: { accept: activity } })).toBeNull();
    expect(await ask('/c/nobody', { headers: { accept: activity } })).toBeNull();
    // A removed community's page is a 410 for people; a peer is told 404, as a 410 reads as deleted for good.
    await seedCommunityRemoval(community);
    expect((await ask('/c/news', { headers: { accept: activity } }))?.status).toBe(404);
    expect((await ask('/ap/c.news'))?.status).toBe(404);
    expect((await ask('/ap/u.nobody'))?.status).toBe(404);
    expect((await ask('/ap/post/0190b7a8-0000-7000-8000-000000000001'))?.status).toBe(404);
    expect((await ask('/nodeinfo/9.9'))?.status).toBe(404);
    expect((await ask('/.well-known/webfinger?resource=acct:nobody@fed-a.test'))?.status).toBe(404);
  });

  test('on a fresh instance, whose instance actor is at the root, /actor names nothing and /actor/inbox is no inbox', async () => {
    expect(await ask('/actor', { headers: { accept: activity } })).toBeNull();
    expect((await ask('/actor/outbox'))?.status).toBe(404);
    expect((await ask('/actor/inbox', { method: 'POST', body: '{}', headers: { 'content-type': activity } }))?.status).toBe(404);
  });

  test('WebFinger and NodeInfo answer on their well-known paths', async () => {
    const webfinger = (await ask('/.well-known/webfinger?resource=acct:alice@fed-a.test'))!;
    expect(webfinger.headers.get('content-type')).toContain('application/jrd+json');
    expect(((await webfinger.json()) as { subject: string }).subject).toBe('acct:alice@fed-a.test');
    expect(((await (await ask('/.well-known/nodeinfo'))!.json()) as { links: unknown[] }).links).toHaveLength(2);
    expect(((await (await ask('/nodeinfo/2.1'))!.json()) as { software: { name: string } }).software.name).toBe('feddit-core');
  });

  test('every inbox takes a POST, and an unsigned one is answered 401', async () => {
    for (const path of ['/inbox', '/ap/u.alice/inbox', '/ap/c.news/inbox', '/u/alice/inbox', '/c/news/inbox']) {
      const response = (await ask(path, { method: 'POST', body: '{}', headers: { 'content-type': activity } }))!;
      expect(response.status, path).toBe(401);
    }
  });

  test('an inbox POST is counted by the address the caller resolved, a forwarded one behind Traefik included', async () => {
    const inbox = `${origin}/inbox`;
    const body = '{}';
    const stranger = { keyId: 'https://unknown.test/u/someone#main-key', privateKeyPem: rsaKeys().privateKeyPem };
    const post = (context: FederationContext, extra: Record<string, string> = {}) => {
      const headers = signDelivery(stranger, inbox, body);
      for (const [name, value] of Object.entries(extra)) headers.set(name, value);
      return handleFederationRequest(new Request(inbox, { method: 'POST', body, headers }), context);
    };
    const spend = (address: string) => {
      for (let n = 0; n < lookupBudgets.discovery.perAddress; n++) takeKeyLookup('discovery', { address, host: 'unknown.test' });
    };
    resetKeyFetchBudget();

    // A spent address is refused before anything is fetched, so the stranger's key is never looked for.
    spend('203.0.113.1');
    expect((await post({ peer: '203.0.113.1' }))?.status).toBe(429);
    vi.stubEnv('FEDDIT_CORE_TRUSTED_PROXY', 'traefik');
    try {
      expect((await post({ peer: '10.0.0.2' }, { 'x-forwarded-for': '10.9.9.9, 203.0.113.1' }))?.status).toBe(429);
    } finally {
      vi.unstubAllEnvs();
    }
    resetKeyFetchBudget();
  });

  test('a GET of an inbox and a write to a document are 405, and never 410 or 418', async () => {
    const inbox = (await ask('/inbox'))!;
    expect(inbox.status).toBe(405);
    expect(inbox.headers.get('allow')).toBe('POST');
    const write = (await ask('/ap/u.alice', { method: 'POST', body: '{}' }))!;
    expect(write.status).toBe(405);
    expect(write.headers.get('allow')).toBe('GET, HEAD');
  });

  test('a write to a page path is left to the UI', async () => {
    expect(await ask('/u/alice', { method: 'POST', body: '{}', headers: { accept: activity } })).toBeNull();
  });

  test('HEAD has the headers of the GET and no body', async () => {
    const response = (await ask('/ap/u.alice', { method: 'HEAD' }))!;
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/activity+json');
    expect(await response.text()).toBe('');
  });

  test('a failure behind the scenes is 503 with Retry-After, not a 500', async () => {
    // No local instance row: the origin cannot be read, as when the server starts before migrate.
    await truncateAll();
    delete (globalThis as { __fedditCoreOrigin?: unknown }).__fedditCoreOrigin;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = (await ask('/ap/u.alice'))!;
    log.mockRestore();
    expect(response.status).toBe(503);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('an instance actor imported from PieFed, at /actor', () => {
  const origin = 'https://feddit.test';
  const ask = (path: string, init: RequestInit = {}) => handleFederationRequest(new Request(`${origin}${path}`, init));

  beforeEach(async () => {
    await truncateAll();
    const instance = await seedInstance('feddit.test', true);
    const actor = await seedActor(instance, 'Application', 'feddit.test', {
      apId: `${origin}/actor`,
      inboxUrl: `${origin}/actor/inbox`,
      outboxUrl: `${origin}/actor/outbox`,
      sharedInboxUrl: `${origin}/inbox`,
    });
    await seedSigningKey(actor);
  });

  test('is served at its stored id with its key, by Accept as the root is, and the root names nothing', async () => {
    const response = (await ask('/actor', { headers: { accept: activity } }))!;
    expect(response.status).toBe(200);
    const json = (await response.json()) as { type: string; id: string; inbox: string; publicKey: { id: string; owner: string } };
    expect(json).toMatchObject({ type: 'Application', id: `${origin}/actor`, inbox: `${origin}/actor/inbox` });
    expect(json.publicKey).toMatchObject({ id: `${origin}/actor#main-key`, owner: `${origin}/actor` });
    expect(isFederationRequest(new Request(`${origin}/actor`, { headers: { accept: browser } }))).toBe(false);
    expect(await ask('/', { headers: { accept: activity } })).toBeNull();
  });

  test('/actor/inbox is its inbox (an unsigned POST is 401) and /actor/outbox its outbox', async () => {
    const inbox = (await ask('/actor/inbox', { method: 'POST', body: '{}', headers: { 'content-type': activity } }))!;
    expect(inbox.status).toBe(401);
    const outbox = (await ask('/actor/outbox', { headers: { accept: activity } }))!;
    expect(outbox.status).toBe(200);
    expect(((await outbox.json()) as { type: string }).type).toBe('OrderedCollection');
  });
});

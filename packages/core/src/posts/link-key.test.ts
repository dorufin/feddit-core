import type { Principal } from '@feddit-core/schema/authz';
import { eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { db } from '../db/read.ts';
import { posts } from '../db/tables/content.ts';
import { writer } from '../db/write.ts';
import { linkKey } from '../links/key.ts';
import { truncateAll } from '../testing/db.ts';
import { grantFor, outboxEvents } from '../testing/seed-az.ts';
import { seedPostWorld } from '../testing/seed-b1.ts';
import { createPost } from './create.ts';
import { updatePost } from './edit.ts';
import { storeRemotePost, updateRemotePost, type RemotePost } from './remote.ts';

// Every writer of a post's address keeps its key with it.

beforeEach(truncateAll);

const key = (url: string) => linkKey(url, 'https://feddit.test');
const row = async (id: string) => (await db().select().from(posts).where(eq(posts.id, id)))[0]!;
const forget = (id: string) => writer().update(posts).set({ linkKey: null }).where(eq(posts.id, id));

test('a post made and edited here; an edit that changes nothing stays none, also on a post still without its key', async () => {
  const { people, communities } = await seedPostWorld();
  const author: Principal = { kind: 'local', actorId: people.author.id, siteRole: 'user' };
  const make = async (url: string | null) =>
    createPost(await grantFor('post.create', author, { communityId: communities.open.id }), { title: 'A post', url });
  const edit = async (id: string, url: string) => updatePost(await grantFor('post.update', author, { postId: id }), { url });

  const { id } = await make('https://example.com/a?utm_source=x');
  expect((await row(id)).linkKey).toBe(key('https://example.com/a'));
  await edit(id, 'https://example.com/b');
  expect((await row(id)).linkKey).toBe(key('https://example.com/b'));
  await forget(id);
  expect(await edit(id, 'https://example.com/b')).toEqual({ changed: false });

  expect((await row((await make(null)).id)).linkKey).toBeNull();
  expect((await row((await make('https://feddit.test/media/0190')).id)).linkKey).toBeNull();
});

test("a peer's post and its Update; a redelivered Update of a post still without its key is no edit", async () => {
  const { people, communities } = await seedPostWorld();
  const author: Principal = { kind: 'remote', actorId: people.remoteAuthor.id, announcedBy: null };
  const record = (url: string | null): RemotePost => ({
    apId: 'https://lemmy.test/post/1',
    title: 'A post from lemmy',
    url,
    urlContentType: null,
    altText: null,
    thumbnailUrl: null,
    bodyMd: null,
    contentHtml: null,
    sensitive: false,
    nsfl: false,
    language: null,
    publishedAt: new Date('2026-11-01T10:00:00Z'),
    editedAt: null,
    raw: {},
  });
  const { id } = await storeRemotePost(
    await grantFor('post.create', author, { communityId: communities.remote.id }),
    record('http://www.example.com/a/'),
  );
  expect((await row(id)).linkKey).toBe(key('https://example.com/a'));
  const update = async (url: string | null) => updateRemotePost(await grantFor('post.update', author, { postId: id }), record(url));
  await update('https://example.com/b');
  expect((await row(id)).linkKey).toBe(key('https://example.com/b'));

  await forget(id);
  const [before, events] = [await row(id), (await outboxEvents()).length];
  await update('https://example.com/b');
  expect(await row(id)).toEqual(before);
  expect(await outboxEvents()).toHaveLength(events);

  await update(null);
  expect((await row(id)).linkKey).toBeNull();
});

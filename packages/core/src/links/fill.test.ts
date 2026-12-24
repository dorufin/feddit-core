import { eq, inArray, isNotNull } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { db } from '../db/read.ts';
import { posts } from '../db/tables/content.ts';
import { writer } from '../db/write.ts';
import { truncateAll } from '../testing/db.ts';
import { seedPost } from '../testing/seed-az.ts';
import { seedPostWorld } from '../testing/seed-b1.ts';
import { seedActor } from '../testing/seed.ts';
import { fillLinkKeys } from './fill.ts';
import { linkKey } from './key.ts';

beforeEach(truncateAll);

/** The posts' world, and the instance's own actor, which the worker acts as. */
async function world() {
  const seeded = await seedPostWorld();
  await seedActor(seeded.instances.local, 'Application', 'instance');
  return seeded;
}

test('posts get the key their address has, batch by batch; one that has it, or takes none, is left', async () => {
  const { instances, communities, people } = await world();
  const seed = (extra: Partial<typeof posts.$inferInsert>) => seedPost(instances.local, communities.open, people.author, extra);
  const same = [await seed({ url: 'https://example.com/a' }), await seed({ url: 'http://www.example.com/a/?utm_source=x' })];
  const upload = await seed({ url: 'https://feddit.test/media/0190', urlContentType: 'image/webp' });
  const text = await seed({});
  const kept = await seed({ url: 'https://example.com/b', linkKey: linkKey('https://example.com/b', 'https://feddit.test') });

  expect(await fillLinkKeys({ batch: 2, pauseMs: 0 })).toBe(2);

  const key = linkKey('https://example.com/a', 'https://feddit.test');
  const keyOf = async ({ id }: { id: string }) => (await db().select({ key: posts.linkKey }).from(posts).where(eq(posts.id, id)))[0]?.key;
  expect(await Promise.all([...same, upload, text, kept].map(keyOf))).toEqual([key, key, null, null, kept.linkKey]);
  // Nobody edited anything.
  expect(await db().select({ id: posts.id }).from(posts).where(isNotNull(posts.editedAt))).toEqual([]);
  expect(await fillLinkKeys({ batch: 2, pauseMs: 0 })).toBe(0);
});

test('what an older server wrote is put right: another address, and none any more', async () => {
  const { instances, communities, people } = await world();
  const old = linkKey('https://example.com/old', 'https://feddit.test');
  const seed = (extra: Partial<typeof posts.$inferInsert>) =>
    seedPost(instances.local, communities.open, people.author, { linkKey: old, ...extra });
  const moved = await seed({ url: 'https://example.com/new' });
  const emptied = await seed({ url: null });
  const right = await seed({ url: 'https://example.com/old' });
  expect(await fillLinkKeys({ pauseMs: 0 })).toBe(2);
  const keys = await db().select({ id: posts.id, key: posts.linkKey }).from(posts);
  const keyOf = ({ id }: { id: string }) => keys.find((row) => row.id === id)!.key;
  expect([moved, emptied, right].map(keyOf)).toEqual([linkKey('https://example.com/new', 'https://feddit.test'), null, old]);
  expect(await fillLinkKeys({ pauseMs: 0 })).toBe(0);
});

test('a post someone is writing is not waited for: the next pass takes it', async () => {
  const { instances, communities, people } = await world();
  const [held, free] = [
    await seedPost(instances.local, communities.open, people.author, { url: 'https://example.com/a' }),
    await seedPost(instances.local, communities.open, people.author, { url: 'https://example.com/b' }),
  ];
  await writer().transaction(async (t) => {
    await t.select().from(posts).where(eq(posts.id, held.id)).for('update');
    expect(await fillLinkKeys({ pauseMs: 0 })).toBe(1);
  });
  expect(await fillLinkKeys({ pauseMs: 0 })).toBe(1);
  const rows = await db()
    .select({ key: posts.linkKey })
    .from(posts)
    .where(inArray(posts.id, [held.id, free.id]));
  expect(rows.every(({ key }) => key !== null)).toBe(true);
});

import { eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { setModeratorAs } from '../communities/moderators.ts';
import { db } from '../db/read.ts';
import { posts } from '../db/tables/content.ts';
import { readModlogPage } from '../modlog/page.ts';
import { truncateAll } from '../testing/db.ts';
import { admin, outboxEvents, seedAdmin, seedModerator, seedPost, writeCounts } from '../testing/seed-az.ts';
import { localUser, seedActor, seedInstance } from '../testing/seed.ts';
import { banAs, lockAs, pinAs, removeAs, restoreAs, siteBanAs, unbanAs, unlockAs, unpinAs } from './service.ts';

beforeEach(truncateAll);

async function world() {
  const local = await seedInstance('feddit.test');
  const moderator = await seedActor(local, 'Person', 'moderator');
  const owner = await seedActor(local, 'Person', 'owner');
  const author = await seedActor(local, 'Person', 'author');
  const stranger = await seedActor(local, 'Person', 'stranger');
  const boss = await seedAdmin(local, 'boss');
  const community = await seedActor(local, 'Group', 'technik');
  await seedModerator(community, moderator);
  await seedModerator(community, owner, { role: 'owner' });
  const post = await seedPost(local, community, author);
  return { moderator, owner, author, stranger, boss, community, post, mod: localUser(moderator.id) };
}

/** The outbox payloads, read as plain records. */
const events = async () => (await outboxEvents()) as Record<string, unknown>[];
const postRow = async (id: string) => (await db().select().from(posts).where(eq(posts.id, id)))[0]!;

test('a removal, a community ban and a site ban need a reason; the authority is checked first', async () => {
  const w = await world();
  const target = { kind: 'post', id: w.post.id } as const;
  const member = { communityId: w.community.id, targetActorId: w.author.id };
  const before = await writeCounts();
  expect(await removeAs(localUser(w.stranger.id), target, {})).toEqual({ ok: false, reason: 'mod.moderator_required' });
  expect(await removeAs(w.mod, target, { reason: '   ' })).toEqual({ ok: false, reason: 'reason.required' });
  expect(await banAs(w.mod, member, { expiresAt: null })).toEqual({ ok: false, reason: 'reason.required' });
  expect(await siteBanAs(admin(w.boss.id), w.author.id, { reason: null })).toEqual({ ok: false, reason: 'reason.required' });
  expect(await writeCounts()).toEqual(before);
  expect((await postRow(w.post.id)).removedAt).toBeNull();

  // Restoring and lifting a ban may go without one.
  expect(await removeAs(w.mod, target, { reason: 'Spam' })).toMatchObject({ ok: true });
  expect(await restoreAs(w.mod, target, {})).toMatchObject({ ok: true });
  expect(await banAs(w.mod, member, { reason: 'Spam' })).toMatchObject({ ok: true });
  expect(await unbanAs(w.mod, member, {})).toMatchObject({ ok: true });
});

test('lock, unlock, pin and unpin for a local moderator: refused to others, logged publicly and sent to peers', async () => {
  const w = await world();
  const before = await writeCounts();
  for (const act of [lockAs, pinAs]) {
    expect(await act(localUser(w.stranger.id), w.post.id)).toEqual({ ok: false, reason: 'mod.moderator_required' });
  }
  expect(await writeCounts()).toEqual(before);

  expect(await lockAs(w.mod, w.post.id, { reason: 'Heated' })).toMatchObject({ ok: true });
  expect(await lockAs(w.mod, w.post.id)).toEqual({ ok: false, reason: 'target.locked' });
  expect(await pinAs(w.mod, w.post.id)).toMatchObject({ ok: true });
  expect(await postRow(w.post.id)).toMatchObject({ locked: true, featuredCommunity: true });
  expect(await unlockAs(w.mod, w.post.id)).toMatchObject({ ok: true });
  expect(await unpinAs(w.mod, w.post.id, { public: false })).toMatchObject({ ok: true });
  expect(await postRow(w.post.id)).toMatchObject({ locked: false, featuredCommunity: false });

  // The relay federates local events (local: true); the private unpin stays out of the public log.
  expect((await events()).map((event) => [event.type, event.local, event.locked ?? event.featured])).toEqual([
    ['mod.lock', true, true],
    ['mod.feature', true, true],
    ['mod.lock', true, false],
    ['mod.feature', true, false],
  ]);
  const shown = await readModlogPage({ communityId: w.community.id }, { viewer: null });
  expect(shown.entries.map((entry) => entry.action)).toEqual(['mod.unlock', 'mod.pin', 'mod.lock']);
});

test("the owner's moderator changes reach the public modlog and federation", async () => {
  const w = await world();
  const subject = { communityId: w.community.id, actorId: w.stranger.id };
  expect(await setModeratorAs(w.mod, { ...subject, role: 'moderator' })).toEqual({ ok: false, reason: 'community.owner_required' });
  expect(await setModeratorAs(localUser(w.owner.id), { ...subject, role: 'moderator' })).toMatchObject({ ok: true });
  expect(await setModeratorAs(localUser(w.owner.id), { ...subject, role: null })).toMatchObject({ ok: true });
  const shown = await readModlogPage({ communityId: w.community.id }, { viewer: null });
  expect(shown.entries.map((entry) => entry.action)).toEqual(['community.set_moderator', 'community.set_moderator']);
  expect((await events()).map((event) => [event.type, event.local, event.role])).toEqual([
    ['mod.role', true, 'moderator'],
    ['mod.role', true, null],
  ]);
});

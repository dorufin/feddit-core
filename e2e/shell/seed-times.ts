import { closePools } from '../../packages/core/src/db/pools.ts';
import { localInstance } from '../../packages/core/src/db/local-instance.ts';
import { db } from '../../packages/core/src/db/read.ts';
import { modlog } from '../../packages/core/src/db/tables/moderation.ts';
import { writer } from '../../packages/core/src/db/write.ts';
import { seedPost } from '../../packages/core/src/testing/seed-az.ts';
import { seedActor } from '../../packages/core/src/testing/seed.ts';

// e2e/shell/local-times.spec.ts's seed: a community with a post, and four lines in its modlog, each at a known
// time, whose days fall differently in Tokyo, UTC and Los Angeles. Every run uses fresh names. `node e2e/shell/seed-times.ts` prints them as JSON.
try {
  const suffix = Math.random().toString(36).slice(2, 8);
  const here = await localInstance(db());
  const local = { ...here, domain: new URL(here.origin).host, local: true };
  const community = await seedActor(local, 'Group', `times_${suffix}`);
  const author = await seedActor(local, 'Person', `clock_${suffix}`);
  const publishedAt = new Date('2026-11-03T15:30:00.000Z');
  const post = await seedPost(local, community, author, { title: `Posted at a known time ${suffix}`, publishedAt });
  await writer()
    .insert(modlog)
    .values(
      ['2026-11-03T15:30:00.000Z', '2026-11-03T14:30:00.000Z', '2026-11-03T02:00:00.000Z', '2026-11-02T20:00:00.000Z'].map((at) => ({
        action: 'mod.lock',
        actorId: author.id,
        actorApId: author.apId,
        communityId: community.id,
        communityApId: community.apId,
        targetPostId: post.id,
        targetApId: post.apId,
        authority: { kind: 'local-role' as const, actorId: author.id, role: 'moderator' as const, communityId: community.id },
        createdAt: new Date(at),
      })),
    );
  console.log(JSON.stringify({ post: post.id, community: `times_${suffix}` }));
} finally {
  await closePools();
}

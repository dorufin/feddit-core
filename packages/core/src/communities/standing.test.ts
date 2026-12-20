import { beforeEach, expect, test } from 'vitest';
import { follows } from '../db/tables/follows.ts';
import { writer } from '../db/write.ts';
import { truncateAll } from '../testing/db.ts';
import { seedBan } from '../testing/seed-az.ts';
import { seedCommunityWorld } from '../testing/seed-f.ts';
import { seedActor } from '../testing/seed.ts';
import { communityStandings } from './standing.ts';

beforeEach(truncateAll);

test('one query answers none, pending, joined and banned for a page of communities', async () => {
  const { instances, people } = await seedCommunityWorld();
  const [none, pending, joined, banned, expired] = await Promise.all(
    ['none', 'pending', 'joined', 'banned', 'expired'].map((name) => seedActor(instances.local, 'Group', `st_${name}`)),
  );
  await writer()
    .insert(follows)
    .values([
      { followerId: people.user.id, followeeId: pending!.id, state: 'pending' },
      { followerId: people.user.id, followeeId: joined!.id, state: 'accepted' },
      { followerId: people.user.id, followeeId: banned!.id, state: 'accepted' },
    ]);
  await seedBan(banned!, people.user);
  await seedBan(expired!, people.user, { expiresAt: new Date(Date.now() - 60_000) });
  const ids = [none!, pending!, joined!, banned!, expired!].map(({ id }) => id);
  expect(await communityStandings(people.user.id, [...ids, joined!.id])).toEqual({
    [none!.id]: 'none',
    [pending!.id]: 'pending',
    [joined!.id]: 'joined',
    [banned!.id]: 'banned',
    [expired!.id]: 'none',
  });
  // Another person's follows are not this viewer's.
  expect(await communityStandings(people.admin.id, [joined!.id])).toEqual({ [joined!.id]: 'none' });
  expect(await communityStandings(people.user.id, [])).toEqual({});
});

import { closePools } from '../db/pools.ts';
import { db } from '../db/read.ts';
import { localInstance } from '../db/local-instance.ts';
import { follows } from '../db/tables/follows.ts';
import { writer } from '../db/write.ts';
import { savedPosts } from '../saves/tables.ts';
import { seedBan, seedPost } from './seed-az.ts';
import { seedActor, seedInstance } from './seed.ts';

// What e2e/feeds/join.spec.ts runs against, on fresh names every run: the rows' Join on lists of posts from many
// communities. Each viewer has saved the same six posts (newest first: `kiln` twice, `remote`, `garden`, `joined`,
// `banned`), so their Saved page is the same list whatever else the database holds:
// - `kiln`: a local community, two posts, so one press must change two rows;
// - `remote`: a community on another server, whose follow waits for its Accept (Pending);
// - `garden`: another local community, for the refusal;
// - `joined`: a community every viewer has joined (no Join);
// - `banned`: a community every viewer is banned from (no Join).
// `author` wrote the local posts, so their profile lists rows from three communities. Test code only.
async function e2e() {
  const { seedAccount, PASSWORD } = await import('./seed-a.ts');
  const suffix = Math.random().toString(36).slice(2, 8);
  const origin = (await localInstance(db())).origin;
  const here = { ...(await localInstance(db())), domain: new URL(origin).host, local: true };
  const there = await seedInstance(`fj-${suffix}.lemmy.test`, false);

  const viewers = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => seedAccount(`fjv${n}_${suffix}`)));
  const author = await seedAccount(`fjauthor_${suffix}`);
  const [kiln, garden, joined, banned] = await Promise.all(
    ['kiln', 'garden', 'joined', 'banned'].map((name) => seedActor(here, 'Group', `fj${name}_${suffix}`)),
  );
  const remote = await seedActor(there, 'Group', `fjremote_${suffix}`);
  const remoteAuthor = await seedActor(there, 'Person', `fjrauthor_${suffix}`);

  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const post = (title: string, community: { id: string }, minutes: number, instance = here, by: { id: string } = { id: author.actorId }) =>
    seedPost(instance, community, by, { title: `${title} ${suffix}`, bodyMd: title, publishedAt: at(minutes) });
  const rows = [
    await post('Kiln first', kiln!, 1),
    await post('Kiln second', kiln!, 2),
    await post('Remote tiles', remote, 3, there, remoteAuthor),
    await post('Garden frost', garden!, 4),
    await post('Joined notes', joined!, 5),
    await post('Banned rules', banned!, 6),
  ];
  for (const viewer of viewers) {
    await writer()
      .insert(savedPosts)
      .values(rows.map((row, index) => ({ ownerId: viewer.actorId, postId: row.id, savedAt: at(index) })));
    await writer().insert(follows).values({ followerId: viewer.actorId, followeeId: joined!.id, state: 'accepted' });
    await seedBan(banned!, { id: viewer.actorId });
  }

  return {
    suffix,
    password: PASSWORD,
    viewers: viewers.map(({ name }) => name),
    author: author.name,
    communities: {
      kiln: kiln!.name,
      garden: garden!.name,
      joined: joined!.name,
      banned: banned!.name,
      remote: `${remote.name}@${there.domain}`,
    },
    titles: Object.fromEntries(
      ['kiln', 'kilnSecond', 'remote', 'garden', 'joined', 'banned'].map((key, index) => [key, rows[index]!.title]),
    ),
  };
}

if (import.meta.main) {
  try {
    const [command] = process.argv.slice(2);
    if (command === 'e2e') console.log(JSON.stringify(await e2e()));
    else throw new Error('usage: node packages/core/src/testing/seed-feed-join.ts e2e');
  } finally {
    await closePools();
  }
}

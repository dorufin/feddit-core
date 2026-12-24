import { closePools } from '../db/pools.ts';
import { db } from '../db/read.ts';
import { localInstance } from '../db/local-instance.ts';
import { follows } from '../db/tables/follows.ts';
import { writer } from '../db/write.ts';
import { linkKey } from '../links/key.ts';
import { seedPost } from './seed-az.ts';
import { seedActor, seedInstance } from './seed.ts';

// What e2e/cross-posts runs against, on fresh names every run: one link in four communities, and what is not told of it.
// - `quiet`: the post most tests start from, in the local community `tide`, with no comments;
// - `busy` in `harbour` (152 comments), `remote` on another server (9), `small` in `clocks` (2);
// - a removed post of the link in `hidden`, which nobody is told of;
// - `alone`: a post whose link nobody else has;
// - `empty`: a post without comments, whose link is also in `long`, a community named in one long word.
// The viewer has joined the local communities, so their Subscribed holds the local posts and nothing else, whatever the
// database has. Test code only.
async function e2e() {
  const { seedAccount, PASSWORD } = await import('./seed-a.ts');
  const suffix = Math.random().toString(36).slice(2, 8);
  const { origin, ...instance } = await localInstance(db());
  const here = { ...instance, domain: new URL(origin).host, local: true };
  const there = await seedInstance(`xp-${suffix}.lemmy.test`, false);
  const viewer = await seedAccount(`xpviewer_${suffix}`);
  const author = await seedAccount(`xpauthor_${suffix}`);
  const group = (name: string, displayName: string) => seedActor(here, 'Group', `xp${name}_${suffix}`, { displayName });
  const communities = {
    tide: await group('tide', 'Tidepools'),
    harbour: await group('harbour', 'Harbour Towns'),
    clocks: await group('clocks', 'Clocks'),
    hidden: await group('hidden', 'Hidden Bay'),
    free: await group('free', 'Reading Group'),
    long: await group('long', 'Harbourandestuaryheritagevolunteersnorthandsouth'),
  };
  const remote = await seedActor(there, 'Group', `xpremote_${suffix}`, { displayName: 'Far Shore' });
  const remoteAuthor = await seedActor(there, 'Person', `xprauthor_${suffix}`);

  const link = `https://news.example/${suffix}/clock`;
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const post = (title: string, community: { id: string }, minutes: number, extra: object = {}, url = link) =>
    seedPost(
      here,
      community,
      { id: author.actorId },
      {
        title: `${title} ${suffix}`,
        url,
        linkKey: linkKey(url, origin),
        publishedAt: at(minutes),
        ...extra,
      },
    );
  const posts = {
    quiet: await post('Quiet clock', communities.tide, 30, { bodyMd: 'Wrong on purpose.\n\nAny others?' }),
    busy: await post('Busy clock', communities.harbour, 90, { commentCount: 152, upvotes: 487, downvotes: 1 }),
    small: await post('Small clock', communities.clocks, 60, { commentCount: 2, upvotes: 1 }),
    alone: await post('Lone map', communities.harbour, 40, {}, `https://maps.example/${suffix}`),
    empty: await post('Empty pier', communities.tide, 45, {}, `https://pier.example/${suffix}`),
  };
  await post('Long pier', communities.long, 46, { commentCount: 1204 }, `https://pier.example/${suffix}`);
  await post('Removed clock', communities.hidden, 20, { commentCount: 900, removedAt: new Date() });
  // The same page, written another way.
  const other = `http://www.news.example/${suffix}/clock/?utm_source=feed`;
  await seedPost(there, remote, remoteAuthor, {
    title: `Far clock ${suffix}`,
    url: other,
    linkKey: linkKey(other, origin),
    commentCount: 9,
    publishedAt: at(50),
  });

  await writer()
    .insert(follows)
    .values(Object.values(communities).map(({ id }) => ({ followerId: viewer.actorId, followeeId: id, state: 'accepted' as const })));

  return {
    password: PASSWORD,
    viewer: viewer.name,
    author: author.name,
    link,
    handles: Object.fromEntries(Object.entries(communities).map(([key, { name }]) => [key, name])),
    posts: Object.fromEntries(Object.entries(posts).map(([key, { id, title }]) => [key, { id, title }])),
  };
}

if (import.meta.main) {
  try {
    const [command] = process.argv.slice(2);
    if (command === 'e2e') console.log(JSON.stringify(await e2e()));
    else throw new Error('usage: node packages/core/src/testing/seed-cross.ts e2e');
  } finally {
    await closePools();
  }
}

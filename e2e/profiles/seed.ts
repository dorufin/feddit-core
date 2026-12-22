import { randomUUID } from 'node:crypto';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { db } from '../../packages/core/src/db/read.ts';
import { localInstance } from '../../packages/core/src/db/local-instance.ts';
import { updateProfileAs } from '../../packages/core/src/profiles/update.ts';
import { PASSWORD, seedAccount, seedTwoFactor } from '../../packages/core/src/testing/seed-a.ts';
import { seedBan, seedComment, seedModerator, seedPost } from '../../packages/core/src/testing/seed-az.ts';
import { localUser, seedActor, seedInstance } from '../../packages/core/src/testing/seed.ts';

// The profile review cases, on the lane database (DATABASE_URL from scripts/lane.sh):
// `node e2e/profiles/seed.ts` prints the cast as JSON, on fresh names every run.
// - `long`: a remote person with a long name, on a long host, a long display name and no activity;
// - `prolific`: a local person with more posts than one page holds;
// - `visitor`, `moderator` (of the community `prolific` posts in, and of `other`) and `admin` (two-factor on), who
//   open `prolific`'s profile;
// - `target`, with a post in `community`, whom the moderator bans and lets back in;
// - `talker`, with a bio that has a footnote, a post in `community`, and three comments there, newest first: a reply to
//   `visitor`'s comment and one on the post itself, both under `prolific`'s first post, and one under their own post;
// - `banned`, with a post in `community` and in `other`, banned from `community` already.
try {
  const suffix = Math.random().toString(36).slice(2, 8);
  const host = new URL((await localInstance(db())).origin).host;
  const local = { ...(await localInstance(db())), domain: host, local: true };
  const far = await seedInstance(`a-very-long-subdomain-${suffix}.some-instance.example`, false);
  const long = await seedActor(far, 'Person', `a_very_long_account_name_${suffix}`, {
    displayName: 'Maximiliane Konstantinopolitanische-Donaudampfschifffahrtsgesellschaft',
    fetchedAt: new Date(Date.now() - 3_600_000),
  });
  const [prolific, visitor, moderator, admin, target, banned, talker] = await Promise.all(
    ['prolific', 'visitor', 'moderator', 'admin', 'target', 'banned', 'talker'].map((role) =>
      seedAccount(`e2p${role}_${suffix}`, role === 'admin' ? { role: 'admin' } : {}),
    ),
  );
  const totpSecret = `e2-profile-totp-secret-${suffix}`.padEnd(32, '0');
  await seedTwoFactor(admin!.userId, totpSecret);
  const community = await seedActor(local, 'Group', `e2pc_${suffix}`);
  await seedModerator(community, { id: moderator!.actorId });
  const other = await seedActor(local, 'Group', `e2po_${suffix}`);
  await seedModerator(other, { id: moderator!.actorId });
  await seedPost(local, community, { id: target!.actorId }, { title: `Target post ${suffix}` });
  for (const place of [community, other]) await seedPost(local, place, { id: banned!.actorId }, { title: `Banned post ${suffix}` });
  await seedBan(community, { id: banned!.actorId });
  const posts: string[] = [];
  let first: Awaited<ReturnType<typeof seedPost>> | undefined;
  // Newest first: one more than a page (20) and a few, so the second page is short.
  for (let n = 0; n < 23; n++) {
    const title = `Prolific post ${String(n).padStart(2, '0')} ${suffix}`;
    const post = await seedPost(
      local,
      community,
      { id: prolific!.actorId },
      { title, bodyMd: title, publishedAt: new Date(Date.now() - n * 60_000) },
    );
    first ??= post;
    posts.push(title);
  }
  const by = { id: talker!.actorId };
  await updateProfileAs(localUser(by.id), by.id, { bio: 'Answers **glaze** questions[^1] slowly.\n\n[^1]: But properly.' });
  const own = await seedPost(local, community, by, { title: `Talker post ${suffix}`, publishedAt: new Date(Date.now() - 7_200_000) });
  const at = (minutes: number) => ({ publishedAt: new Date(Date.now() - minutes * 60_000) });
  const above = await seedComment(local, first!, { id: visitor!.actorId }, { bodyMd: `Asked ${suffix}`, ...at(50) });
  const label = (id: string) => id.replaceAll('-', '_');
  const replyId = randomUUID();
  const longText = 'Drop the cobalt to half a percent and let the iron do the work. '.repeat(6);
  const comments = {
    reply: await seedComment(local, first!, by, {
      ...at(10),
      id: replyId,
      parentId: above.id,
      path: `${label(above.id)}.${label(replyId)}`,
      bodyMd: `> Quoted from above.\n\nReply ${suffix}.\n\n[The second](https://example.com/second) paragraph. ${longText}`,
    }),
    onPost: await seedComment(local, first!, by, { bodyMd: `On the post ${suffix}`, ...at(20) }),
    onOwn: await seedComment(local, own, by, { bodyMd: `On my own ${suffix}`, ...at(30) }),
  };
  console.log(
    JSON.stringify({
      suffix,
      password: PASSWORD,
      long: { handle: `${long.name}@${far.domain}`, name: long.name, host: far.domain, displayName: long.displayName },
      prolific: { name: prolific!.name, id: prolific!.actorId, posts },
      talker: {
        name: talker!.name,
        post: { id: own.id, title: own.title },
        replied: { id: first!.id, title: first!.title },
        comments: { reply: comments.reply.id, onPost: comments.onPost.id, onOwn: comments.onOwn.id },
      },
      target: { name: target!.name, id: target!.actorId },
      banned: { name: banned!.name, id: banned!.actorId },
      other: { name: other.name },
      visitor: { name: visitor!.name },
      moderator: { name: moderator!.name },
      admin: { name: admin!.name, email: admin!.email, password: PASSWORD, totpSecret, backupCodes: [] },
      community: { handle: `${community.name}@${host}`, name: community.name },
    }),
  );
} finally {
  await closePools();
}

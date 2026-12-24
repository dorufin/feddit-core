import { asc, gt, sql } from 'drizzle-orm';
import { setTimeout as pause } from 'node:timers/promises';
import { authorize } from '../authz/authorize.ts';
import { systemPrincipal } from '../authz/system.ts';
import { db } from '../db/read.ts';
import { localInstance } from '../db/local-instance.ts';
import { posts } from '../db/tables/content.ts';
import { defineMutation } from '../tx/mutation.ts';
import { linkKey } from './key.ts';

// Keeps every post's `link_key` the one its address has, a few posts at a time, while the site runs: it gives the posts from
// before the column theirs, and puts right what a server of an older version wrote while a release rolled out or was taken
// back, which knows the address but not its key. A pass walks the table by id once and writes only where the key differs,
// so it needs no record of how far it got: a worker that stops starts over (links/job.ts runs a pass a day).

/** Rows read at a time, and the rest between two reads, so that a pass over a large table stays in the background. */
export const linkKeyFill = { batch: 500, pauseMs: 50 } as const;

type Wrong = { id: string; url: string | null; key: string | null };

/**
 * Writes the keys of one batch; returns how many. A post someone is writing just now is left for the next pass (SKIP
 * LOCKED), so this never waits on anyone, and one whose address changed since it was read is left as well.
 */
const fillBatch = defineMutation({
  action: 'post.fill_link_keys',
  emits: ['post.link_keys_filled'],
  async run(t, _grant, wrong: readonly Wrong[]) {
    const ids = sql.param(wrong.map(({ id }) => id));
    const filled = await t.db.execute<{ id: string }>(sql`
      with held as (
        select id from ${posts} where id = any(${ids}::uuid[]) order by id for no key update skip locked)
      update ${posts} set link_key = made.key
      from held, unnest(${ids}::uuid[], ${sql.param(wrong.map(({ url }) => url))}::text[], ${sql.param(wrong.map(({ key }) => key))}::uuid[])
        as made(id, url, key)
      where ${posts.id} = held.id and made.id = held.id and ${posts.url} is not distinct from made.url and ${posts.linkKey} is distinct from made.key
      returning ${posts.id}`);
    if (filled.length > 0) await t.emit({ type: 'post.link_keys_filled', v: 1, rows: filled.length });
    return filled.length;
  },
});

/** One pass over every post; returns how many keys it wrote, one taken back included. */
export async function fillLinkKeys(options: { batch?: number; pauseMs?: number; signal?: AbortSignal | undefined } = {}): Promise<number> {
  const { batch = linkKeyFill.batch, pauseMs = linkKeyFill.pauseMs, signal } = options;
  const principal = await systemPrincipal(db(), 'scheduled');
  const { origin } = await localInstance(db());
  let filled = 0;
  let after = '00000000-0000-0000-0000-000000000000';
  while (!signal?.aborted) {
    const rows = await db()
      .select({ id: posts.id, url: posts.url, linkKey: posts.linkKey })
      .from(posts)
      .where(gt(posts.id, after))
      .orderBy(asc(posts.id))
      .limit(batch);
    const wrong = rows.flatMap(({ id, url, linkKey: held }): Wrong[] => {
      const key = linkKey(url, origin);
      return key === held ? [] : [{ id, url, key }];
    });
    if (wrong.length > 0) {
      const decision = await authorize('post.fill_link_keys', principal, {});
      if (!decision.ok) throw new Error(`post.fill_link_keys refused: ${decision.reason}`);
      filled += await fillBatch(decision.grant, wrong);
    }
    const last = rows.at(-1);
    if (!last || rows.length < batch) break;
    after = last.id;
    // An abort ends the pause, and with it the pass.
    await pause(pauseMs, undefined, { signal }).catch(() => undefined);
  }
  return filled;
}

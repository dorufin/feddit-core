import { asc, gt, sql } from 'drizzle-orm';
import { setTimeout as pause } from 'node:timers/promises';
import { authorize } from '../authz/authorize.ts';
import { systemPrincipal } from '../authz/system.ts';
import { db } from '../db/read.ts';
import { localInstance } from '../db/local-instance.ts';
import { posts } from '../db/tables/content.ts';
import { defineMutation } from '../tx/mutation.ts';
import { linkKey } from './key.ts';

// Gives the posts from before `posts.link_key` their key, a few at a time, while the site runs. A pass walks the table by
// id once and writes only where a key is missing, so it needs no record of how far it got: a worker that stops starts
// over and skips what is done, and the daily pass (links/job.ts) also catches posts that a server of an older version
// wrote while a release rolled out.

/** Rows read at a time, and the rest between two reads, so that a pass over a large table stays in the background. */
export const linkKeyFill = { batch: 500, pauseMs: 50 } as const;

type Missing = { id: string; url: string; key: string };

/**
 * Writes the keys of one batch; returns how many. A post someone is writing just now is left for the next pass (SKIP
 * LOCKED), so this never waits on anyone, and one whose address changed since it was read keeps what its writer set.
 */
const fillBatch = defineMutation({
  action: 'post.fill_link_keys',
  emits: ['post.link_keys_filled'],
  async run(t, _grant, missing: readonly Missing[]) {
    const ids = sql.param(missing.map(({ id }) => id));
    const filled = await t.db.execute<{ id: string }>(sql`
      with held as (
        select id from ${posts} where id = any(${ids}::uuid[]) and link_key is null order by id for no key update skip locked)
      update ${posts} set link_key = made.key
      from held, unnest(${ids}::uuid[], ${sql.param(missing.map(({ url }) => url))}::text[], ${sql.param(missing.map(({ key }) => key))}::uuid[])
        as made(id, url, key)
      where ${posts.id} = held.id and made.id = held.id and ${posts.url} = made.url
      returning ${posts.id}`);
    if (filled.length > 0) await t.emit({ type: 'post.link_keys_filled', v: 1, rows: filled.length });
    return filled.length;
  },
});

/** One pass over every post; returns how many got a key. */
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
    const missing = rows.flatMap(({ id, url, linkKey: held }): Missing[] => {
      const key = held === null ? linkKey(url, origin) : null;
      return url !== null && key !== null ? [{ id, url, key }] : [];
    });
    if (missing.length > 0) {
      const decision = await authorize('post.fill_link_keys', principal, {});
      if (!decision.ok) throw new Error(`post.fill_link_keys refused: ${decision.reason}`);
      filled += await fillBatch(decision.grant, missing);
    }
    const last = rows.at(-1);
    if (!last || rows.length < batch) break;
    after = last.id;
    // An abort ends the pause, and with it the pass.
    await pause(pauseMs, undefined, { signal }).catch(() => undefined);
  }
  return filled;
}

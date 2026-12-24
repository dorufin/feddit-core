import type { Uuid } from '@feddit-core/schema/ids';
import { sql } from 'drizzle-orm';
import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { showNsfw } from '../communities/gate.ts';
import { readPool } from '../db/pools.ts';
import { db } from '../db/read.ts';
import { posts } from '../db/tables/content.ts';
import { writer } from '../db/write.ts';
import type { PostRow, Viewer } from '../posts/read.ts';
import { seedBulk } from '../testing/seed-c1.ts';
import { seedPerson } from '../testing/seed-f.ts';
import { seedInstance } from '../testing/seed.ts';
import { countCrossPosts, countQuery, discussionsOf, newestOfLink } from './find.ts';

// The one query cross-posts add to a page of posts, on the feeds' performance world (feeds/perf.test.ts): 100,000 posts, of
// which 38,000 have a link of their own and 32,000 share 200 links, and the viewer blocks 100 people, 50 communities and
// 20 instances. A page of ordinary posts, a page where every post's link is one of the 200, and a feed's deepest address
// (200 rows). Opt-in, as the feeds' is:
//   FEDDIT_CORE_FEED_PERF=1 [FEED_PERF_PLANS=<file>] pnpm exec vitest run --project core packages/core/src/cross-posts/perf.test.ts

const runs = 20;
const budgetMs = { ordinary: 10, busy: 50, deep: 100 };

const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!;

describe.skipIf(!process.env.FEDDIT_CORE_FEED_PERF)('cross-post performance', () => {
  let blocker: Viewer;

  beforeAll(async () => {
    const local = await seedInstance('feddit.test');
    await seedBulk({ local });
    const person = await seedPerson(local, 'blocker');
    blocker = { actorId: person.id as Uuid, siteRole: 'user' };
    const w = writer();
    await w.execute(
      sql`insert into person_blocks select ${person.id}::uuid, id from actors where kind = 'Person' and not local order by random() limit 100`,
    );
    await w.execute(
      sql`insert into community_blocks select ${person.id}::uuid, id from actors where kind = 'Group' order by random() limit 50`,
    );
    await w.execute(
      sql`insert into instance_blocks select ${person.id}::uuid, id from instances where not local order by random() limit 20`,
    );
    // 38,000 links in one post each, and 200 links in some 160 posts each.
    await w.execute(sql`
      with linked as (select id, row_number() over (order by id) as n from posts where url is not null)
      update posts set link_key = md5(case when n <= 38000 then 'one ' || n else 'busy ' || n % 200 end)::uuid
      from linked where linked.id = posts.id`);
    await w.execute(sql`
      with plain as (select id, row_number() over (order by published_at) as n from posts where url is null limit 30000)
      update posts set link_key = md5('busy ' || n % 200)::uuid from plain where plain.id = posts.id`);
    await w.execute(sql`vacuum analyze posts`);
    await w.execute(sql`analyze`);
  }, 300_000);

  const pageOf = (limit: number, busy: boolean): Promise<PostRow[]> =>
    db()
      .select()
      .from(posts)
      .where(
        busy
          ? sql`${posts.id} in (select distinct on (link_key) id from posts where link_key in (select link_key from posts where link_key is not null group by link_key having count(*) > 50))`
          : sql`${posts.linkKey} is not null and ${posts.linkKey} not in (select link_key from posts where link_key is not null group by link_key having count(*) > 1)`,
      )
      .limit(limit);

  test('a page asks one query, on the index, whose cost does not grow with how often a link is posted', async () => {
    const report: string[] = [];
    const plans: string[] = [];
    const slow: string[] = [];
    for (const [name, rows] of [
      ['ordinary', await pageOf(20, false)],
      ['busy', await pageOf(20, true)],
      ['deep', await pageOf(200, true)],
    ] as const) {
      expect(rows).toHaveLength(name === 'deep' ? 200 : 20);
      for (const viewer of [null, blocker]) {
        const label = `${name}, ${viewer ? 'blocks 100/50/20' : 'signed out'}`;
        const timings: number[] = [];
        for (let run = 0; run <= runs; run += 1) {
          const began = performance.now();
          await countCrossPosts(db(), rows, viewer, showNsfw);
          if (run > 0) timings.push(performance.now() - began);
        }
        report.push(
          `${label.padEnd(32)} p50 ${[...timings].sort((a, b) => a - b)[runs / 2]!.toFixed(1)} ms  p95 ${p95(timings).toFixed(1)} ms`,
        );
        if (p95(timings) >= budgetMs[name]) slow.push(report.at(-1)!);
        const { sql: text, params } = db()
          .select({ id: sql`id` })
          .from(sql`(${countQuery(rows, viewer, showNsfw)}) as counted`)
          .toSQL();
        const plan = (await readPool().client.unsafe(`explain (analyze, buffers) ${text}`, params as never[]))
          .map((line) => String(line['QUERY PLAN']))
          .join('\n');
        plans.push(`== ${label}\n${plan}`);
        expect(plan).toMatch(/Index Scan using posts_link_key on posts found/);
        expect(plan).not.toMatch(/Seq Scan on posts/);
      }
    }
    const [busy] = await pageOf(1, true);
    const began = performance.now();
    expect((await discussionsOf(db(), busy!.linkKey!, blocker, { nsfw: showNsfw })).length).toBeLessThanOrEqual(newestOfLink);
    report.push(`the list of a busy link: ${(performance.now() - began).toFixed(1)} ms`);
    console.log(report.join('\n'));
    if (process.env.FEED_PERF_PLANS) writeFileSync(process.env.FEED_PERF_PLANS, [...report, ...plans].join('\n\n'));
    expect(slow).toEqual([]);
  }, 300_000);
});

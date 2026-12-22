import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { at, createdAt, enumCheck, id } from '../db/columns.ts';
import { actors } from '../db/tables/actors.ts';

const lineStates = ['queued', 'running', 'done'] as const;
const outcomes = ['added', 'already', 'not_found', 'not_community', 'removed', 'failed'] as const;
/** How a line of an add list ended. `added` is on Home and asked to join; whether its server has answered is the follow's own state. */
export type AddOutcome = (typeof outcomes)[number];

/**
 * The remote communities on Home while `home.shows` is `chosen`. A community on this site is always on
 * Home and has no row. A removed community keeps its row, so restoring it puts it back.
 */
export const homeCommunities = pgTable('home_communities', {
  communityId: uuid('community_id')
    .primaryKey()
    .references(() => actors.id, { onDelete: 'cascade' }),
  addedBy: uuid('added_by').references(() => actors.id, { onDelete: 'set null' }),
  addedAt: at('added_at').notNull().defaultNow(),
});

/** The one account this site follows communities with (account.ts). Its actor cannot be deleted while the row names it. */
export const siteAccount = pgTable(
  'site_account',
  {
    /** Always true, so there is at most one row. */
    only: boolean('only').primaryKey().default(true),
    actorId: uuid('actor_id')
      .notNull()
      .unique()
      .references(() => actors.id),
    createdAt: createdAt(),
  },
  (t) => [check('site_account_only', sql`${t.only}`)],
);

/** A list of addresses an admin asked to add to Home. Kept a week after its last line ends. */
export const homeAdds = pgTable('home_adds', {
  id: id(),
  /** Each community is put on Home as this admin, so the list stops when they are no longer one. */
  requestedBy: uuid('requested_by').references(() => actors.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
  finishedAt: at('finished_at'),
});

/** One address of a list, in its order. The worker claims lines under a lease, one at a time for each host. */
export const homeAddLines = pgTable(
  'home_add_lines',
  {
    addId: uuid('add_id')
      .notNull()
      .references(() => homeAdds.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    address: text('address').notNull(),
    /** The server the address names; empty when the line has no address. */
    host: text('host').notNull(),
    state: text('state', { enum: lineStates }).notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: at('next_attempt_at').notNull().defaultNow(),
    /** While in the future, a worker has the line. */
    leaseUntil: at('lease_until'),
    outcome: text('outcome', { enum: outcomes }),
    /** Why it failed, or why the last attempt did while it waits for the next: a refusal code. */
    reason: text('reason'),
    communityId: uuid('community_id').references(() => actors.id, { onDelete: 'set null' }),
  },
  (t) => [
    primaryKey({ columns: [t.addId, t.position] }),
    enumCheck('home_add_lines_state', t.state, lineStates),
    enumCheck('home_add_lines_outcome', t.outcome, outcomes),
    check('home_add_lines_done', sql`(${t.state} = 'done') = (${t.outcome} is not null)`),
    index('home_add_lines_due')
      .on(t.nextAttemptAt)
      .where(sql`${t.state} <> 'done'`),
  ],
);

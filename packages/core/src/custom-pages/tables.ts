import { index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { customPageShown } from '@feddit-core/schema/custom-pages';
import { at, createdAt, enumCheck, id } from '../db/columns.ts';
import { actors } from '../db/tables/actors.ts';

/**
 * A custom page's draft: title, address, how it is shown and code. `published_revision` points at the revision visitors
 * see, null while the page is not live; saving the draft never changes it. `version` counts the saves, so a save made
 * from an older one is refused. No other page's draft has the address (the index), nor is one live at it (write.ts).
 */
export const customPages = pgTable(
  'custom_pages',
  {
    id: id(),
    title: text('title').notNull(),
    address: text('address').notNull().unique(),
    shown: text('shown', { enum: customPageShown }).notNull(),
    code: text('code').notNull(),
    version: integer('version').notNull().default(1),
    publishedRevision: uuid('published_revision').references(() => customPageRevisions.id),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => actors.id),
    updatedAt: at('updated_at').notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [enumCheck('custom_pages_shown', t.shown, customPageShown)],
);

/** What was published, append-only as page_revisions is. No foreign key to the page: the history outlives a deleted one. */
export const customPageRevisions = pgTable(
  'custom_page_revisions',
  {
    id: id(),
    pageId: uuid('page_id').notNull(),
    title: text('title').notNull(),
    address: text('address').notNull(),
    shown: text('shown', { enum: customPageShown }).notNull(),
    code: text('code').notNull(),
    publishedBy: uuid('published_by')
      .notNull()
      .references(() => actors.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('custom_page_revisions_page').on(t.pageId, t.createdAt),
    enumCheck('custom_page_revisions_shown', t.shown, customPageShown),
  ],
);

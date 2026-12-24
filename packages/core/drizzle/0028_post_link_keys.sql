-- The key of each post's link, and the index that finds the other posts of a link (cross-posts). Adding the column rewrites
-- no row (nullable, no default), but takes an ACCESS EXCLUSIVE lock on posts, and the migrator runs every pending file in
-- one transaction: the lock is held until the last of them is done, so reads of posts wait too, not only writes. What it
-- waits for is chiefly the index: empty as it is made, since no post has a key yet, but its build reads the whole table
-- once. The 5 s lock_timeout bounds only the wait for the lock (behind a long transaction such as a running dump it fails
-- and rolls back; run migrate again later), not that read. A large site makes both by hand first, each statement on its
-- own and outside any transaction, so that nobody waits:
--   SET lock_timeout = '5s';
--   ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "link_key" uuid;
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "posts_link_key" ON "posts" USING btree ("link_key","published_at" DESC NULLS LAST) WHERE "posts"."link_key" is not null and "posts"."deleted_at" is null and "posts"."removed_at" is null;
-- and this migration then does nothing. A concurrent build that fails leaves an invalid index of this name: drop it and
-- build again before migrating. The worker fills in the keys of the posts there are (links/fill.ts), not this file.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "link_key" uuid;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "posts_link_key" ON "posts" USING btree ("link_key","published_at" DESC NULLS LAST) WHERE "posts"."link_key" is not null and "posts"."deleted_at" is null and "posts"."removed_at" is null;

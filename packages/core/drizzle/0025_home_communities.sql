-- The communities on Home, the site's own account and the lists of communities admins add. New tables only.
-- Their references to actors each take a lock on that table (writes to it wait, reads do not) for an instant:
-- the new tables are empty, so nothing is scanned. The wait for that lock is bounded, as in 0023: behind a
-- long transaction on actors it fails and rolls back whole instead of queueing every write; run migrate again.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "home_add_lines" (
	"add_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"address" text NOT NULL,
	"host" text NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone,
	"outcome" text,
	"reason" text,
	"community_id" uuid,
	CONSTRAINT "home_add_lines_add_id_position_pk" PRIMARY KEY("add_id","position"),
	CONSTRAINT "home_add_lines_state" CHECK ("home_add_lines"."state" in ('queued', 'running', 'done')),
	CONSTRAINT "home_add_lines_outcome" CHECK ("home_add_lines"."outcome" in ('added', 'already', 'not_found', 'not_community', 'removed', 'failed')),
	CONSTRAINT "home_add_lines_done" CHECK (("home_add_lines"."state" = 'done') = ("home_add_lines"."outcome" is not null))
);
--> statement-breakpoint
CREATE TABLE "home_adds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"requested_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "home_communities" (
	"community_id" uuid PRIMARY KEY NOT NULL,
	"added_by" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_account" (
	"only" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_account_actor_id_unique" UNIQUE("actor_id"),
	CONSTRAINT "site_account_only" CHECK ("site_account"."only")
);
--> statement-breakpoint
ALTER TABLE "home_add_lines" ADD CONSTRAINT "home_add_lines_add_id_home_adds_id_fk" FOREIGN KEY ("add_id") REFERENCES "public"."home_adds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_add_lines" ADD CONSTRAINT "home_add_lines_community_id_actors_id_fk" FOREIGN KEY ("community_id") REFERENCES "public"."actors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_adds" ADD CONSTRAINT "home_adds_requested_by_actors_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."actors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_communities" ADD CONSTRAINT "home_communities_community_id_actors_id_fk" FOREIGN KEY ("community_id") REFERENCES "public"."actors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_communities" ADD CONSTRAINT "home_communities_added_by_actors_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."actors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_account" ADD CONSTRAINT "site_account_actor_id_actors_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_add_lines_due" ON "home_add_lines" USING btree ("next_attempt_at") WHERE "home_add_lines"."state" <> 'done';
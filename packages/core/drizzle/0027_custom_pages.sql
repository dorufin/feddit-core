-- Custom pages: each page's draft, and what was published, append-only as page_revisions is (0009). New tables only.
-- Their references to actors take a lock on that table for an instant; the wait for it is bounded, as in 0025.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "custom_page_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"page_id" uuid NOT NULL,
	"title" text NOT NULL,
	"address" text NOT NULL,
	"shown" text NOT NULL,
	"code" text NOT NULL,
	"published_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_page_revisions_shown" CHECK ("custom_page_revisions"."shown" in ('inside', 'full'))
);
--> statement-breakpoint
CREATE TABLE "custom_pages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"address" text NOT NULL,
	"shown" text NOT NULL,
	"code" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"published_revision" uuid,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_pages_address_unique" UNIQUE("address"),
	CONSTRAINT "custom_pages_shown" CHECK ("custom_pages"."shown" in ('inside', 'full'))
);
--> statement-breakpoint
ALTER TABLE "custom_page_revisions" ADD CONSTRAINT "custom_page_revisions_published_by_actors_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_pages" ADD CONSTRAINT "custom_pages_published_revision_custom_page_revisions_id_fk" FOREIGN KEY ("published_revision") REFERENCES "public"."custom_page_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_pages" ADD CONSTRAINT "custom_pages_updated_by_actors_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."actors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "custom_page_revisions_page" ON "custom_page_revisions" USING btree ("page_id","created_at");--> statement-breakpoint
CREATE TRIGGER custom_page_revisions_append_only BEFORE UPDATE OR DELETE ON "custom_page_revisions" FOR EACH ROW EXECUTE FUNCTION feddit_core_append_only();--> statement-breakpoint
CREATE TRIGGER custom_page_revisions_no_truncate BEFORE TRUNCATE ON "custom_page_revisions" FOR EACH STATEMENT EXECUTE FUNCTION feddit_core_append_only();

-- The bytes of the site's own logo, dark logo and favicon. One new table that refers to no other, so nothing waits on a lock.
CREATE TABLE "site_image_files" (
	"hash" text PRIMARY KEY NOT NULL,
	"mime_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_image_files_hash" CHECK ("site_image_files"."hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "site_image_files_mime_type" CHECK ("site_image_files"."mime_type" in ('image/png', 'image/jpeg', 'image/webp'))
);

CREATE TABLE "signup_answer_counts" (
	"question_id" uuid NOT NULL,
	"option_id" text NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "signup_answer_counts_question_id_option_id_pk" PRIMARY KEY("question_id","option_id"),
	CONSTRAINT "signup_answer_counts_n" CHECK ("signup_answer_counts"."n" >= 0)
);
--> statement-breakpoint
CREATE TABLE "signup_answer_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "signup_answer_texts_text" CHECK (char_length("signup_answer_texts"."text") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "signup_questions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"kind" text NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"other" boolean DEFAULT false NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signup_questions_kind" CHECK ("signup_questions"."kind" in ('choice', 'text')),
	CONSTRAINT "signup_questions_text" CHECK (char_length("signup_questions"."text") between 1 and 200),
	CONSTRAINT "signup_questions_options" CHECK (jsonb_typeof("signup_questions"."options") = 'array' and jsonb_array_length("signup_questions"."options") <= 12)
);
--> statement-breakpoint
ALTER TABLE "signup_answer_counts" ADD CONSTRAINT "signup_answer_counts_question_id_signup_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."signup_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_answer_texts" ADD CONSTRAINT "signup_answer_texts_question_id_signup_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."signup_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "signup_answer_texts_question" ON "signup_answer_texts" USING btree ("question_id","id");
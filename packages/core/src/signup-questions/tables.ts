import type { SignupOption } from '@feddit-core/schema/signup-questions';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { at, createdAt, enumCheck, id } from '../db/columns.ts';

const kinds = ['choice', 'text'] as const;

/** The questions Finish your account asks, in `position` order (ties by id). */
export const signupQuestions = pgTable(
  'signup_questions',
  {
    id: id(),
    position: integer('position').notNull(),
    text: text('text').notNull(),
    kind: text('kind', { enum: kinds }).notNull(),
    /** `{ id, label }[]`: ids are random and stay with their option, so counts follow it through edits. */
    options: jsonb('options')
      .$type<SignupOption[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    other: boolean('other').notNull().default(false),
    required: boolean('required').notNull().default(false),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [
    enumCheck('signup_questions_kind', t.kind, kinds),
    check('signup_questions_text', sql`char_length(${t.text}) between 1 and 200`),
    check('signup_questions_options', sql`jsonb_typeof(${t.options}) = 'array' and jsonb_array_length(${t.options}) <= 12`),
  ],
);

/**
 * How many sign-ups chose each option (`other` for "Somewhere else", `skipped` for none). No
 * account id and no time: only the totals.
 */
export const signupAnswerCounts = pgTable(
  'signup_answer_counts',
  {
    questionId: uuid('question_id')
      .notNull()
      .references(() => signupQuestions.id, { onDelete: 'cascade' }),
    optionId: text('option_id').notNull(),
    n: integer('n').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.questionId, t.optionId] }), check('signup_answer_counts_n', sql`${t.n} >= 0`)],
);

/**
 * Typed answers ("Somewhere else" and short text), with no account id and no time: the id is
 * random (not uuidv7, which carries the time), so a site with few sign-ups cannot match an answer
 * back to an account by order or date.
 */
export const signupAnswerTexts = pgTable(
  'signup_answer_texts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => signupQuestions.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
  },
  (t) => [
    check('signup_answer_texts_text', sql`char_length(${t.text}) between 1 and 200`),
    index('signup_answer_texts_question').on(t.questionId, t.id),
  ],
);

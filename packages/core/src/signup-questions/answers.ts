import type { RefusalReason } from '@feddit-core/schema/refusal';
import {
  SIGNUP_OTHER,
  SIGNUP_OTHER_MAX,
  SIGNUP_SKIPPED,
  SIGNUP_TEXT_ANSWER_MAX,
  type SignupAnswersInput,
  type SignupQuestion,
} from '@feddit-core/schema/signup-questions';
import { asc, eq, sql } from 'drizzle-orm';
import { forShare } from '../authz/policy.ts';
import { db, type Queryable } from '../db/read.ts';
import type { WriteTx } from '../db/write.ts';
import { storable } from '../storable.ts';
import { signupAnswerCounts, signupAnswerTexts, signupQuestions } from './tables.ts';

/** The questions Finish your account asks, in order; `lock` reads them FOR SHARE, so none is removed before the answers are written. */
export async function askedQuestions(q: Queryable = db(), lock = false): Promise<SignupQuestion[]> {
  return forShare(
    q
      .select({
        id: signupQuestions.id,
        text: signupQuestions.text,
        kind: signupQuestions.kind,
        options: signupQuestions.options,
        other: signupQuestions.other,
        required: signupQuestions.required,
      })
      .from(signupQuestions)
      .where(eq(signupQuestions.enabled, true))
      .orderBy(asc(signupQuestions.position), asc(signupQuestions.id)),
    lock,
  );
}

/** What a sign-up's answers add: one count per question, and the typed text. */
export type CheckedAnswers = { counts: { questionId: string; optionId: string }[]; texts: { questionId: string; text: string }[] };

const fits = (text: string, max: number) => text.length <= max && storable.allows(text);

/**
 * The answers against the questions asked now. An option that is not (or no longer) offered counts
 * as no answer; the "Somewhere else" box counts only with "Somewhere else" chosen (without scripts it
 * is always shown). A question left unanswered counts as skipped, or refuses when it is required.
 */
export function checkAnswers(
  questions: readonly SignupQuestion[],
  input: SignupAnswersInput,
):
  | { ok: true; answers: CheckedAnswers }
  | { ok: false; reason: Extract<RefusalReason, 'signup.answer_required' | 'signup.answer_invalid'> } {
  const answers: CheckedAnswers = { counts: [], texts: [] };
  for (const question of questions) {
    const given = input[question.id];
    const value = given?.value.trim() ?? '';
    let answered = false;
    if (question.kind === 'choice') {
      if (value === SIGNUP_OTHER && question.other) {
        const other = given?.other?.trim() ?? '';
        if (!fits(other, SIGNUP_OTHER_MAX)) return { ok: false, reason: 'signup.answer_invalid' };
        answers.counts.push({ questionId: question.id, optionId: SIGNUP_OTHER });
        if (other) answers.texts.push({ questionId: question.id, text: other });
        answered = true;
      } else if (question.options.some((option) => option.id === value)) {
        answers.counts.push({ questionId: question.id, optionId: value });
        answered = true;
      }
    } else if (value) {
      if (!fits(value, SIGNUP_TEXT_ANSWER_MAX)) return { ok: false, reason: 'signup.answer_invalid' };
      answers.texts.push({ questionId: question.id, text: value });
      answered = true;
    }
    if (!answered) {
      if (question.required) return { ok: false, reason: 'signup.answer_required' };
      answers.counts.push({ questionId: question.id, optionId: SIGNUP_SKIPPED });
    }
  }
  return { ok: true, answers };
}

/** Adds the answers, inside the transaction that creates the account: they are written only if it is. */
export async function recordAnswers(t: WriteTx, answers: CheckedAnswers): Promise<void> {
  if (answers.counts.length > 0)
    await t
      .insert(signupAnswerCounts)
      .values(answers.counts.map((count) => ({ ...count, n: 1 })))
      .onConflictDoUpdate({
        target: [signupAnswerCounts.questionId, signupAnswerCounts.optionId],
        set: { n: sql`${signupAnswerCounts.n} + 1` },
      });
  if (answers.texts.length > 0) await t.insert(signupAnswerTexts).values(answers.texts);
}

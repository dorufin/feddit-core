import { type } from 'arktype';
import { IsoDate, Uuid } from './ids.ts';

// Sign-up questions: written by admins on Registration and invites, asked on Finish your account.
// Answers are kept as counts per option and as typed text, with no link to the account.

export const SIGNUP_QUESTIONS_MAX = 10;
export const SIGNUP_QUESTION_TEXT_MAX = 200;
export const SIGNUP_OPTION_LABEL_MAX = 80;
export const SIGNUP_OPTIONS_MAX = 12;
/** The "Somewhere else" box. */
export const SIGNUP_OTHER_MAX = 100;
/** A short-text question's answer. */
export const SIGNUP_TEXT_ANSWER_MAX = 200;
/** The option id a "Somewhere else" answer counts under. */
export const SIGNUP_OTHER = 'other';
/** The count of sign-ups that left an optional question unanswered. */
export const SIGNUP_SKIPPED = 'skipped';

export const SignupQuestionKind = type("'choice' | 'text'");
export type SignupQuestionKind = typeof SignupQuestionKind.infer;

/** An option's id is random and stays with it through edits and moves, so its counts follow it. */
export const SignupOption = type({ id: 'string', label: 'string' });
export type SignupOption = typeof SignupOption.infer;

/** A question as Finish your account asks it. */
export const SignupQuestion = type({
  id: Uuid,
  text: 'string',
  kind: SignupQuestionKind,
  options: SignupOption.array(),
  /** "Somewhere else" with a text box, for a choice question. */
  other: 'boolean',
  required: 'boolean',
});
export type SignupQuestion = typeof SignupQuestion.infer;

/** A question as the admin pages show it. */
export const SignupQuestionAdmin = SignupQuestion.and({ enabled: 'boolean', answers: 'number.integer >= 0', createdAt: IsoDate });
export type SignupQuestionAdmin = typeof SignupQuestionAdmin.infer;

/** What a person sent for one question: an option id (or `other`) or the typed text, and the "Somewhere else" box. */
export type SignupAnswerInput = { value: string; other?: string };
/** The answers by question id, as Finish your account posts them. */
export type SignupAnswersInput = Readonly<Record<string, SignupAnswerInput>>;

/** One question's answers for admins: counts per option and typed text, never who gave them. */
export type SignupAnswersSummary = {
  question: SignupQuestionAdmin;
  answered: number;
  skipped: number;
  /** Per current option, in order; then `other` when offered. */
  counts: { id: string; label: string; n: number }[];
  /** Answers counted under options removed since: one line. */
  removed: number;
  /** "Somewhere else" or short-text answers, in no meaningful order. */
  texts: string[];
  /** All the typed answers there are (texts may hold fewer). */
  textCount: number;
};

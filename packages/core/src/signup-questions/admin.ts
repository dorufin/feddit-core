import type { ActingPrincipal, Principal } from '@feddit-core/schema/authz';
import {
  SIGNUP_OPTION_LABEL_MAX,
  SIGNUP_OPTIONS_MAX,
  SIGNUP_OTHER,
  SIGNUP_QUESTION_TEXT_MAX,
  SIGNUP_QUESTIONS_MAX,
  SIGNUP_SKIPPED,
  type SignupAnswersSummary,
  type SignupOption,
  type SignupQuestionAdmin,
  type SignupQuestionKind,
} from '@feddit-core/schema/signup-questions';
import { and, asc, count, eq, gt, ne, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { adminReader } from '../authz/admin-read.ts';
import { authorize } from '../authz/authorize.ts';
import { db, type Queryable } from '../db/read.ts';
import { refusedAsResult, type Result } from '../identity/result.ts';
import { writeModlog } from '../modlog/write.ts';
import { storable } from '../storable.ts';
import { defineMutation } from '../tx/mutation.ts';
import { Refused } from '../tx/refused.ts';
import { signupAnswerCounts, signupAnswerTexts, signupQuestions } from './tables.ts';

// The admin side of the sign-up questions: an admin with two-factor adds, edits, moves and removes
// them (settings.update on one key, as Google sign-in's row; a private modlog row each), and reads
// the answers as counts and as typed text, never who gave them.

/** The settings key the grant names: it reaches the questions and nothing else. */
const KEY = 'signup.questions';
/** Typed answers listed per question unless all are asked for. */
const TEXTS_SHOWN = 50;

const columns = {
  id: signupQuestions.id,
  text: signupQuestions.text,
  kind: signupQuestions.kind,
  options: signupQuestions.options,
  other: signupQuestions.other,
  required: signupQuestions.required,
  enabled: signupQuestions.enabled,
  createdAt: signupQuestions.createdAt,
};

async function readQuestions(q: Queryable, id?: string): Promise<SignupQuestionAdmin[]> {
  const only = (column: typeof signupQuestions.id | typeof signupAnswerCounts.questionId) =>
    id === undefined ? undefined : eq(column, id);
  const [rows, counted, typed] = await Promise.all([
    q.select(columns).from(signupQuestions).where(only(signupQuestions.id)).orderBy(asc(signupQuestions.position), asc(signupQuestions.id)),
    // Answers given: every count but the skips, and for a text question its typed answers.
    q
      .select({ questionId: signupAnswerCounts.questionId, n: sql<number>`sum(${signupAnswerCounts.n})::int` })
      .from(signupAnswerCounts)
      .where(and(ne(signupAnswerCounts.optionId, SIGNUP_SKIPPED), only(signupAnswerCounts.questionId)))
      .groupBy(signupAnswerCounts.questionId),
    q
      .select({ questionId: signupAnswerTexts.questionId, n: count() })
      .from(signupAnswerTexts)
      .where(id === undefined ? undefined : eq(signupAnswerTexts.questionId, id))
      .groupBy(signupAnswerTexts.questionId),
  ]);
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    answers: (row.kind === 'text' ? typed : counted).find((total) => total.questionId === row.id)?.n ?? 0,
  }));
}

/** Whether anyone answered the question: a choice or typed text (skips say nothing of the kind). */
async function hasAnswers(q: Queryable, id: string): Promise<boolean> {
  const [counted] = await q
    .select({ id: signupAnswerCounts.questionId })
    .from(signupAnswerCounts)
    .where(and(eq(signupAnswerCounts.questionId, id), ne(signupAnswerCounts.optionId, SIGNUP_SKIPPED), gt(signupAnswerCounts.n, 0)))
    .limit(1);
  if (counted) return true;
  const [typed] = await q.select({ id: signupAnswerTexts.id }).from(signupAnswerTexts).where(eq(signupAnswerTexts.questionId, id)).limit(1);
  return typed !== undefined;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every question, asked or not, in order, with how many answered it; for an admin only (adminReader). */
export async function adminSignupQuestions(viewer: ActingPrincipal | null): Promise<Result<{ questions: SignupQuestionAdmin[] }>> {
  const allowed = await adminReader(viewer);
  if (!allowed.ok) return allowed;
  return { ok: true, questions: await readQuestions(db()) };
}

/** One question, for its edit page; target.not_found for an id that names none. */
export async function adminSignupQuestion(viewer: ActingPrincipal | null, id: string): Promise<Result<{ question: SignupQuestionAdmin }>> {
  const allowed = await adminReader(viewer);
  if (!allowed.ok) return allowed;
  const [question] = uuid.test(id) ? await readQuestions(db(), id) : [];
  return question ? { ok: true, question } : { ok: false, reason: 'target.not_found' };
}

/**
 * Each question's answers: counts per current option (and "Somewhere else"), the answers counted
 * under options removed since as one number, and the typed text in the order of its random ids,
 * which says nothing about when it was given. `all`: the question whose typed answers are all listed.
 */
export async function signupAnswers(viewer: ActingPrincipal | null, all?: string): Promise<Result<{ answers: SignupAnswersSummary[] }>> {
  const allowed = await adminReader(viewer);
  if (!allowed.ok) return allowed;
  const q = db();
  const questions = await readQuestions(q);
  const answers = await Promise.all(
    questions.map(async (question): Promise<SignupAnswersSummary> => {
      const [counts, texts, [total]] = await Promise.all([
        q
          .select({ id: signupAnswerCounts.optionId, n: signupAnswerCounts.n })
          .from(signupAnswerCounts)
          .where(eq(signupAnswerCounts.questionId, question.id)),
        q
          .select({ text: signupAnswerTexts.text })
          .from(signupAnswerTexts)
          .where(eq(signupAnswerTexts.questionId, question.id))
          .orderBy(asc(signupAnswerTexts.id))
          .limit(all === question.id ? Number.MAX_SAFE_INTEGER : TEXTS_SHOWN),
        q.select({ n: count() }).from(signupAnswerTexts).where(eq(signupAnswerTexts.questionId, question.id)),
      ]);
      const n = (id: string) => counts.find((row) => row.id === id)?.n ?? 0;
      const known = new Set([...question.options.map((option) => option.id), SIGNUP_OTHER, SIGNUP_SKIPPED]);
      return {
        question,
        answered: question.answers,
        skipped: n(SIGNUP_SKIPPED),
        counts:
          question.kind === 'text'
            ? []
            : [
                ...question.options.map((option) => ({ id: option.id, label: option.label, n: n(option.id) })),
                ...(question.other || n(SIGNUP_OTHER) > 0 ? [{ id: SIGNUP_OTHER, label: '', n: n(SIGNUP_OTHER) }] : []),
              ],
        removed: counts.filter((row) => !known.has(row.id)).reduce((sum, row) => sum + row.n, 0),
        texts: texts.map((row) => row.text),
        textCount: total?.n ?? 0,
      };
    }),
  );
  return { ok: true, answers };
}

/** A question as the admin's form sends it; an option's id is null for a new one, and `id` null adds the question. */
export type SignupQuestionDraft = {
  id: string | null;
  text: string;
  kind: SignupQuestionKind;
  options: { id: string | null; label: string }[];
  other: boolean;
  required: boolean;
  enabled: boolean;
};

export type SignupQuestionChange =
  { op: 'save'; question: SignupQuestionDraft } | { op: 'move'; id: string; direction: 'up' | 'down' } | { op: 'remove'; id: string };

const newOptionId = () => randomBytes(6).toString('base64url');

/** What a modlog row says of a question. */
const described = (question: {
  text: string;
  kind: string;
  options: SignupOption[];
  other: boolean;
  required: boolean;
  enabled: boolean;
}) => ({
  text: question.text,
  kind: question.kind,
  options: question.options.map((option) => option.label),
  other: question.other,
  required: question.required,
  enabled: question.enabled,
});

/**
 * Adds, edits, moves or removes a question, one at a time under one lock (the order and the cap of
 * 10 hold with two admins at once). Removing a question removes its answers too. Each change writes
 * a modlog row (settings.update, not public) and signup.questions_changed. Throws settings.invalid
 * for a draft that breaks the limits, target.not_found for a question that is gone, and
 * signup.kind_fixed for a change of kind once the question has answers (the same rule as
 * SignupQuestionAdmin.answers, which the edit page reads to show the kind as fixed).
 */
export const changeSignupQuestions = defineMutation({
  action: 'settings.update',
  emits: ['signup.questions_changed'],
  recheck: true,
  async run(t, grant, change: SignupQuestionChange): Promise<{ id: string }> {
    // The target comes from the grant: a settings.update grant for any other keys does not reach these rows.
    if (grant.subject.keys.length !== 1 || grant.subject.keys[0] !== KEY)
      throw new TypeError(`changeSignupQuestions needs a grant for ${KEY} alone`);
    await t.db.execute(sql`select pg_advisory_xact_lock(hashtext(${KEY}))`);
    const all = await t.db.select().from(signupQuestions).orderBy(asc(signupQuestions.position), asc(signupQuestions.id)).for('update');
    const targetId = change.op === 'save' ? change.question.id : change.id;
    const before = targetId === null ? undefined : all.find((row) => row.id === targetId);
    if (targetId !== null && !before) throw new Refused('settings.update', 'target.not_found');
    let id: string;
    let kind: 'added' | 'edited' | 'moved' | 'removed';
    let changes: Record<string, { before: unknown; after: unknown }>;
    if (change.op === 'remove') {
      id = change.id;
      kind = 'removed';
      changes = { [KEY]: { before: before && described(before), after: null } };
      await t.db.delete(signupQuestions).where(eq(signupQuestions.id, id));
    } else if (change.op === 'move') {
      id = change.id;
      kind = 'moved';
      const order = all.map((row) => row.id);
      const from = order.indexOf(id);
      const to = change.direction === 'up' ? from - 1 : from + 1;
      if (to < 0 || to >= order.length) return { id };
      [order[from], order[to]] = [order[to]!, order[from]!];
      // Renumbered whole, so positions stay distinct whatever an earlier write left.
      for (const [position, rowId] of order.entries())
        if (all.find((row) => row.id === rowId)?.position !== position)
          await t.db.update(signupQuestions).set({ position }).where(eq(signupQuestions.id, rowId));
      changes = { [`${KEY}.position`]: { before: from + 1, after: to + 1 } };
    } else {
      const draft = change.question;
      // Answers given under one kind would be counted under the other.
      if (before && before.kind !== draft.kind && (await hasAnswers(t.db, before.id)))
        throw new Refused('settings.update', 'signup.kind_fixed');
      const known = new Set(before?.options.map((option) => option.id));
      // An option id the draft names twice keeps it once, on its first row: two options never share counts.
      const taken = new Set<string>();
      const options =
        draft.kind === 'choice'
          ? draft.options.map((option) => {
              const id = option.id !== null && known.has(option.id) && !taken.has(option.id) ? option.id : newOptionId();
              taken.add(id);
              return { id, label: option.label };
            })
          : [];
      const values = {
        text: draft.text,
        kind: draft.kind,
        options,
        other: draft.kind === 'choice' && draft.other,
        required: draft.required,
        enabled: draft.enabled,
      };
      if (before) {
        id = before.id;
        kind = 'edited';
        await t.db
          .update(signupQuestions)
          .set({ ...values, updatedAt: sql`now()` })
          .where(eq(signupQuestions.id, id));
      } else {
        if (all.length >= SIGNUP_QUESTIONS_MAX) throw new Refused('settings.update', 'settings.invalid');
        kind = 'added';
        const position = all.reduce((max, row) => Math.max(max, row.position + 1), 0);
        const [row] = await t.db
          .insert(signupQuestions)
          .values({ ...values, position })
          .returning({ id: signupQuestions.id });
        if (!row) throw new Error('signup question insert returned nothing');
        id = row.id;
      }
      changes = { [KEY]: { before: before ? described(before) : null, after: described(values) } };
    }
    const modlogId = await writeModlog(t.db, grant, { community: null, target: null, reason: null, details: { public: false, changes } });
    await t.emit({ type: 'signup.questions_changed', v: 1, questionId: id, change: kind, actorId: grant.actorId, modlogId });
    return { id };
  },
});

const fits = (text: string, max: number) => text.length > 0 && text.length <= max && storable.allows(text);

/** The draft trimmed (empty options dropped), or null when it breaks the limits. */
export function checkedDraft(draft: SignupQuestionDraft): SignupQuestionDraft | null {
  const text = draft.text.trim();
  const options =
    draft.kind === 'choice'
      ? draft.options.map((option) => ({ ...option, label: option.label.trim() })).filter((option) => option.label)
      : [];
  if (!fits(text, SIGNUP_QUESTION_TEXT_MAX)) return null;
  if (options.length > SIGNUP_OPTIONS_MAX || options.some((option) => !fits(option.label, SIGNUP_OPTION_LABEL_MAX))) return null;
  if (draft.kind === 'choice' && options.length === 0) return null;
  return { ...draft, text, options };
}

/**
 * changeSignupQuestions for web: authorize (an admin whose session passed two-factor, as every
 * admin write), then check a draft against the limits (settings.invalid) before writing.
 */
export async function changeSignupQuestionsAs(principal: Principal, change: SignupQuestionChange): Promise<Result<{ id: string }>> {
  const decision = await authorize('settings.update', principal, { keys: [KEY] });
  if (!decision.ok) return decision;
  let checked = change;
  if (change.op === 'save') {
    const question = checkedDraft(change.question);
    if (!question) return { ok: false, reason: 'settings.invalid' };
    if (question.id !== null && !uuid.test(question.id)) return { ok: false, reason: 'target.not_found' };
    checked = { op: 'save', question };
  } else if (!uuid.test(change.id)) return { ok: false, reason: 'target.not_found' };
  return refusedAsResult(() => changeSignupQuestions(decision.grant, checked));
}

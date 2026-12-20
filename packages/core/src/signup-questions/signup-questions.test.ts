import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { desc, eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { db } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { modlog } from '../db/tables/moderation.ts';
import { writer } from '../db/write.ts';
import { createPending } from '../identity/pending.ts';
import { registerPasswordless } from '../registration/register.ts';
import { cookieJar } from '../testing/cookie-jar.ts';
import { truncateAll } from '../testing/db.ts';
import { seedAccount, seedInvite, seedLocalInstance, seedTwoFactor } from '../testing/seed-a.ts';
import { adminSignupQuestions, changeSignupQuestionsAs, signupAnswers, type SignupQuestionDraft } from './admin.ts';
import { askedQuestions } from './answers.ts';
import { signupAnswerCounts, signupAnswerTexts } from './tables.ts';

// Sign-up questions: who may change them, what a change keeps, and the answers a sign-up writes,
// only with its account and with nothing that names it.

let admin: ActingPrincipal;
let inviteCode: string;
beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
  const rosa = await seedAccount('rosa', { role: 'admin' });
  await seedTwoFactor(rosa.userId);
  admin = { kind: 'local', actorId: rosa.actorId, siteRole: 'admin' };
  inviteCode = (await seedInvite(rosa.actorId, { maxUses: 5 })).code;
});

const draft = (question: Partial<SignupQuestionDraft> = {}): SignupQuestionDraft => ({
  id: null,
  text: 'How did you find us?',
  kind: 'choice',
  options: [
    { id: null, label: 'Search engine' },
    { id: null, label: 'A friend' },
  ],
  other: true,
  required: true,
  enabled: true,
  ...question,
});

async function add(question: Partial<SignupQuestionDraft> = {}) {
  const added = await changeSignupQuestionsAs(admin, { op: 'save', question: draft(question) });
  if (!added.ok) throw new Error(added.reason);
  return added.id;
}

async function signUp(name: string, answers?: Record<string, { value: string; other?: string }>) {
  const cookie = await writer().transaction((tx) =>
    createPending(tx, { email: `${name}@example.test`, via: 'email', google: null, invite: null }),
  );
  return registerPasswordless({ headers: cookieJar([cookie]).headers(), name, age: 30, inviteCode, answers });
}

test('only an admin with two-factor changes or reads the questions', async () => {
  const member = await seedAccount('sam');
  const sam: ActingPrincipal = { kind: 'local', actorId: member.actorId, siteRole: 'user' };
  expect(await changeSignupQuestionsAs(sam, { op: 'save', question: draft() })).toEqual({ ok: false, reason: 'auth.admin_required' });
  const noTotp = await seedAccount('tom', { role: 'admin' });
  const tom: ActingPrincipal = { kind: 'local', actorId: noTotp.actorId, siteRole: 'admin' };
  expect(await changeSignupQuestionsAs(tom, { op: 'save', question: draft() })).toEqual({ ok: false, reason: 'admin.two_factor_required' });
  expect(await adminSignupQuestions(sam)).toEqual({ ok: false, reason: 'auth.admin_required' });
  expect(await signupAnswers(null)).toEqual({ ok: false, reason: 'auth.required' });
  expect(await askedQuestions()).toEqual([]);
});

test('an edit keeps option ids, moves reorder, and each change is a private modlog row', async () => {
  const first = await add();
  const second = await add({ text: 'What do you want to talk about here?', kind: 'text', options: [], required: false });
  const [before] = await askedQuestions();
  const friend = before?.options[1];
  expect(friend?.label).toBe('A friend');
  expect(
    await changeSignupQuestionsAs(admin, {
      op: 'save',
      question: draft({
        id: first,
        options: [
          { id: friend!.id, label: 'A friend or family' },
          { id: null, label: '  ' },
        ],
      }),
    }),
  ).toEqual({ ok: true, id: first });
  expect((await askedQuestions())[0]?.options).toEqual([{ id: friend!.id, label: 'A friend or family' }]);
  await changeSignupQuestionsAs(admin, { op: 'move', id: second, direction: 'up' });
  expect((await askedQuestions()).map((question) => question.id)).toEqual([second, first]);
  const [row] = await db().select().from(modlog).orderBy(desc(modlog.id)).limit(1);
  expect(row).toMatchObject({ action: 'settings.update', public: false });
  expect(await changeSignupQuestionsAs(admin, { op: 'save', question: draft({ options: [] }) })).toEqual({
    ok: false,
    reason: 'settings.invalid',
  });
});

test('an option id named twice keeps it on the first row only', async () => {
  const id = await add();
  const [kept] = (await askedQuestions())[0]!.options;
  const saved = await changeSignupQuestionsAs(admin, {
    op: 'save',
    question: draft({
      id,
      options: [
        { id: kept!.id, label: 'Search engine' },
        { id: kept!.id, label: 'A search engine' },
      ],
    }),
  });
  expect(saved).toEqual({ ok: true, id });
  const options = (await askedQuestions())[0]!.options;
  expect(options[0]).toEqual(kept);
  expect(options[1]?.id).not.toBe(kept!.id);
});

test("a question's kind changes only while it has no answers", async () => {
  const id = await add({ required: false });
  const toText = () => changeSignupQuestionsAs(admin, { op: 'save', question: draft({ id, kind: 'text', options: [], required: false }) });
  // A skip says nothing of the kind.
  expect(await signUp('ana', { [id]: { value: '' } })).toMatchObject({ ok: true });
  expect(await toText()).toEqual({ ok: true, id });
  const toChoice = () => changeSignupQuestionsAs(admin, { op: 'save', question: draft({ id, required: false }) });
  expect(await signUp('ben', { [id]: { value: 'Kites' } })).toMatchObject({ ok: true });
  expect(await toChoice()).toEqual({ ok: false, reason: 'signup.kind_fixed' });
  expect((await askedQuestions())[0]?.kind).toBe('text');
  // Other edits still save.
  expect(
    await changeSignupQuestionsAs(admin, {
      op: 'save',
      question: draft({ id, kind: 'text', options: [], text: 'Topics?', required: false }),
    }),
  ).toEqual({ ok: true, id });
});

test('a required question left empty refuses the sign-up and writes nothing; answered, counts and text are kept with no account', async () => {
  const found = await add();
  const topics = await add({ text: 'Topics?', kind: 'text', options: [], required: false });
  const [question] = await askedQuestions();
  const search = question!.options[0]!.id;

  expect(await signUp('ana', { [found]: { value: '', other: 'ignored' } })).toEqual({ ok: false, reason: 'signup.answer_required' });
  expect(await db().select().from(actors).where(eq(actors.name, 'ana'))).toEqual([]);
  expect(await db().select().from(signupAnswerCounts)).toEqual([]);

  // "Somewhere else" text counts only with Somewhere else chosen; an empty optional question counts as skipped.
  expect(await signUp('ana', { [found]: { value: search, other: 'not kept' }, [topics]: { value: '' } })).toMatchObject({ ok: true });
  expect(await signUp('ben', { [found]: { value: 'other', other: ' A podcast ' }, [topics]: { value: 'Kites' } })).toMatchObject({
    ok: true,
  });
  const read = await signupAnswers(admin);
  if (!read.ok) throw new Error(read.reason);
  const [choice, text] = read.answers;
  expect(choice).toMatchObject({ answered: 2, skipped: 0, removed: 0, texts: ['A podcast'], textCount: 1 });
  expect(choice?.counts.map(({ id, n }) => [id, n])).toEqual([
    [search, 1],
    [question!.options[1]!.id, 0],
    ['other', 1],
  ]);
  expect(text).toMatchObject({ answered: 1, skipped: 1, texts: ['Kites'] });
  // Nothing in either table names an account or a time.
  expect(Object.keys((await db().select().from(signupAnswerTexts))[0] ?? {}).sort()).toEqual(['id', 'questionId', 'text']);

  // Removing the question removes its answers.
  await changeSignupQuestionsAs(admin, { op: 'remove', id: found });
  expect(await db().select().from(signupAnswerCounts).where(eq(signupAnswerCounts.questionId, found))).toEqual([]);
});

test('a sign-up without answers (every other path) skips the questions', async () => {
  await add();
  expect(await signUp('cat')).toMatchObject({ ok: true });
  expect(await db().select().from(signupAnswerCounts)).toEqual([]);
});

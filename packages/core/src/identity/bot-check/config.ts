import type { ActingPrincipal, Principal } from '@feddit-core/schema/authz';
import type { RefusalReason } from '@feddit-core/schema/refusal';
import { type } from 'arktype';
import { eq, sql } from 'drizzle-orm';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { adminReader } from '../../authz/admin-read.ts';
import { authorize } from '../../authz/authorize.ts';
import { db, type Queryable } from '../../db/read.ts';
import { siteSettings } from '../../db/tables/site.ts';
import { logLine } from '../../log-line.ts';
import { writeModlog } from '../../modlog/write.ts';
import { storable } from '../../storable.ts';
import { defineMutation } from '../../tx/mutation.ts';
import { derivedKey } from '../auth.ts';
import { localHandles } from '../handles.ts';
import { addressKey, attempt } from '../throttle.ts';
import { refusedAsResult } from '../result.ts';
import { SIGN_UP_ACTION, type BotCheckClient, type BotCheckProvider, type CspSources, type Field, type Values } from './provider.ts';
import { isProviderId, providerIds, providers, type ProviderId } from './providers.ts';

// Which bot check the email step of sign-up runs, if any. When CAPTCHA_PROVIDER is set the server
// variables decide alone: every variable its provider needs set and valid, or the check is broken.
// Otherwise an admin's configuration from /admin/sign-in/bot-check applies: one site_settings row (outside the site settings contract, so
// the settings page and its modlog never carry it) holding the chosen provider, whether the check
// is on, and each provider's values, kept per provider so switching back needs no new keys. Secrets
// are sealed with AES-256-GCM under derivedKey('bot-check-secret'), bound to their provider and
// field, and write-only: they are unsealed only for a check, and nothing returns them. The check is
// off unless it is turned on with a provider chosen; turned on with values that are incomplete or no
// longer unseal, it is broken, and a broken check refuses email sign-up (fail closed,
// 2026-12-19) until an admin fixes it; Google sign-up is not checked either way. Read on every call,
// never cached, so a change applies in every process at once.

/** The site_settings row. */
const ROW = 'bot_check.sign_up';
const SEAL_PURPOSE = 'bot-check-secret';
const Stored = type({ provider: 'string | null', enabled: 'boolean', keys: 'Record<string, Record<string, string>>' });
type Stored = typeof Stored.infer;

export type { ProviderId } from './providers.ts';

const env = (name: string) => process.env[name]?.trim() ?? '';

/** Whether `value` may be stored in `field` ('' is no value, which a field always allows). */
function allows(field: Field, value: string): boolean {
  if (value === '') return true;
  if (!storable.allows(value)) return false;
  if (field.kind === 'choice') return field.choices?.includes(value) ?? false;
  if (field.kind === 'number') return /^(0(\.\d{1,3})?|1(\.0{1,3})?)$/.test(value);
  return field.pattern?.test(value) ?? true;
}

/** The fields among `required` that hold no value. */
const missing = (provider: BotCheckProvider, values: Values) => provider.required(values).filter((name) => !values[name]);

type Check = { id: ProviderId; provider: BotCheckProvider; values: Values };

/**
 * The server's check when CAPTCHA_PROVIDER names a provider and each variable it needs is set and valid;
 * otherwise null, with the variables that are missing or not valid when CAPTCHA_PROVIDER is set at all.
 */
function serverCheck(): { check: Check | null; incomplete: string[] } {
  const id = env('CAPTCHA_PROVIDER');
  if (!id) return { check: null, incomplete: [] };
  if (!isProviderId(id)) return { check: null, incomplete: ['CAPTCHA_PROVIDER'] };
  const provider = providers[id];
  const values: Record<string, string> = {};
  const invalid: string[] = [];
  for (const field of provider.fields) {
    const value = env(field.env);
    if (allows(field, value)) values[field.name] = value;
    else invalid.push(field.env);
  }
  const absent = missing(provider, values).flatMap((name) => provider.fields.find((field) => field.name === name)?.env ?? []);
  const incomplete = [...new Set([...invalid, ...absent])];
  return incomplete.length > 0 ? { check: null, incomplete } : { check: { id, provider, values }, incomplete: [] };
}

/** The stored row: null when there is none, `damaged` when it no longer reads as one. */
async function readRow(q: Queryable = db()): Promise<Stored | 'damaged' | null> {
  const [row] = await q.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, ROW));
  if (!row) return null;
  const value = Stored(row.value);
  return value instanceof type.errors ? 'damaged' : value;
}

/** The stored row for the admin side, a damaged one as none: a save writes a whole new one over it. */
async function readStored(q: Queryable = db()): Promise<Stored | null> {
  const row = await readRow(q);
  return row === 'damaged' ? null : row;
}

const b64 = (buffer: Buffer) => buffer.toString('base64url');
/** The associated data: a sealed value opens only in its own provider's field. */
const slot = (id: ProviderId, field: string) => Buffer.from(`${ROW}:${id}:${field}`);

/** `v1.<iv>.<ciphertext>.<tag>`, base64url. */
async function seal(id: ProviderId, field: string, secret: string): Promise<string> {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await derivedKey(SEAL_PURPOSE), iv);
  cipher.setAAD(slot(id, field));
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return ['v1', b64(iv), b64(body), b64(cipher.getAuthTag())].join('.');
}

/** The secret, or null when it cannot be read (a changed auth secret, a damaged or moved value). */
async function unseal(id: ProviderId, field: string, sealed: string): Promise<string | null> {
  const [version, iv, body, tag] = sealed.split('.');
  if (version !== 'v1' || !iv || !body || !tag) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', await derivedKey(SEAL_PURPOSE), Buffer.from(iv, 'base64url'), {
      authTagLength: 16,
    });
    decipher.setAAD(slot(id, field));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** A provider's stored values with its secrets unsealed; null when one no longer unseals. */
async function opened(id: ProviderId, stored: Readonly<Record<string, string>>): Promise<Values | null> {
  const values: Record<string, string> = {};
  for (const field of providers[id].fields) {
    const value = stored[field.name];
    if (!value) continue;
    if (field.kind !== 'secret') values[field.name] = value;
    else {
      const secret = await unseal(id, field.name, value);
      if (secret === null) return null;
      values[field.name] = secret;
    }
  }
  return values;
}

/** The check's state now: `why` names what breaks it, for the log (names only, never a value). */
type CheckNow = { state: 'off' } | { state: 'on'; check: Check } | { state: 'broken'; why: string };

/** The check sign-up runs now, secrets unsealed. The only place a stored secret is unsealed; logs nothing (read on every sign-up page). */
async function checkNow(): Promise<CheckNow> {
  const server = serverCheck();
  if (server.check) return { state: 'on', check: server.check };
  if (server.incomplete.length > 0)
    return { state: 'broken', why: `CAPTCHA_PROVIDER is set but ${server.incomplete.join(', ')} missing or not valid` };
  const stored = await readRow();
  if (stored === 'damaged') return { state: 'broken', why: 'the saved configuration does not read' };
  if (!stored?.enabled || !stored.provider || !isProviderId(stored.provider)) return { state: 'off' };
  const id = stored.provider;
  const values = await opened(id, stored.keys[id] ?? {});
  if (!values) return { state: 'broken', why: `a saved ${id} secret no longer unseals` };
  const absent = missing(providers[id], values);
  if (absent.length > 0) return { state: 'broken', why: `the saved ${id} keys lack ${absent.join(', ')}` };
  return { state: 'on', check: { id, provider: providers[id], values } };
}

/** The one line a broken check logs when it refuses a sign-up. */
const logBroken = (why: string) => console.error(logLine([`bot check: on but cannot run (${why}), so email sign-up is refused`]));

/** Whether sign-up runs a bot check now: `broken` when it is on but cannot run (email sign-up is refused). */
export const botCheckStatus = async (): Promise<CheckNow['state']> => (await checkNow()).state;

/**
 * What the sign-up page loads: while a check is on, the client setup (no secret) and the hosts its CSP must
 * allow; `broken` when it cannot run, so the page offers no email form; null when it is off.
 */
export async function botCheckPage(): Promise<{ client: BotCheckClient; csp: CspSources } | 'broken' | null> {
  const now = await checkNow();
  if (now.state === 'off') return null;
  if (now.state === 'broken') return 'broken';
  return { client: now.check.provider.client(now.check.values), csp: now.check.provider.csp };
}

export type BotCheckOutcome =
  { ok: true; checked: boolean } | { ok: false; reason: 'botcheck.failed' | 'botcheck.unreachable' | 'rate.limited' };

/**
 * Asks the provider about the sign-up page's token for `email`, the address typed. `checked`: a check ran and
 * passed (false when none is on). A missing token is refused without a call, and so is an attempt over the
 * bot-check budget (rate.limited, counted before the call); an unreachable provider refuses too (fail closed),
 * and is logged; so does a check that is on but cannot run (botcheck.unreachable, its wording neutral).
 */
export async function verifyBotCheck(input: {
  token: string;
  email: string;
  ip: string | null;
  userAgent: string | null;
}): Promise<BotCheckOutcome> {
  const now = await checkNow();
  if (now.state === 'off') return { ok: true, checked: false };
  if (now.state === 'broken') {
    logBroken(now.why);
    return { ok: false, reason: 'botcheck.unreachable' };
  }
  const { check } = now;
  const token = input.token.trim();
  // Turnstile's tokens are at most 2048 characters; the others' are shorter.
  if (!token || token.length > 4096) return { ok: false, reason: 'botcheck.failed' };
  const email = input.email.trim();
  const typed = input.ip ? `${email} ${addressKey(input.ip)}` : email;
  if (!(await attempt('bot-check', { ip: input.ip, id: typed })).allowed) return { ok: false, reason: 'rate.limited' };
  const { origin } = await localHandles();
  const verdict = await check.provider.verify(
    { token, ip: input.ip, userAgent: input.userAgent, hostname: new URL(origin).hostname, action: SIGN_UP_ACTION },
    check.values,
  );
  if (verdict.ok) return { ok: true, checked: true };
  if (verdict.reason === 'unreachable')
    console.error(logLine([`bot check: ${check.provider.name} gave no usable answer:`, verdict.detail]));
  return { ok: false, reason: verdict.reason === 'unreachable' ? 'botcheck.unreachable' : 'botcheck.failed' };
}

/**
 * Whether a pending sign-up may finish: one proven by email must have passed the check on the sign-up page
 * while a check is on or broken (a proof from sign in, or one asked for before the check was turned on, has
 * not). Google's are not checked. `quiet`: a broken check is not logged (the Finish page, which only sends the
 * person to the sign-up page; the post that refuses the sign-up logs it).
 */
export async function mayFinishSignUp(
  pending: { via: 'email' | 'google'; botChecked?: boolean | undefined },
  { quiet = false }: { quiet?: boolean } = {},
): Promise<boolean> {
  if (pending.via === 'google' || pending.botChecked === true) return true;
  const now = await checkNow();
  if (now.state === 'broken' && !quiet) logBroken(now.why);
  return now.state === 'off';
}

/** A provider's values as the admin page shows them: never a secret, only whether one is saved. */
export type BotCheckProviderView = {
  id: ProviderId;
  /** The values of its fields that are not secret ('' when none). */
  values: Record<string, string>;
  /** Its secret fields that hold a value. */
  secrets: string[];
};

/** What /admin/sign-in and its Bot check page show. */
export type BotCheckAdminView = {
  /** `server`: the server variables set the check and the page is read only. */
  source: 'server' | 'stored';
  provider: ProviderId | null;
  /** The stored switch (true under the server). */
  enabled: boolean;
  /** Whether sign-up runs the check now: false when it is off, or on but broken (keys incomplete or no longer unsealing). */
  active: boolean;
  /** On but unable to run (sign-up refuses email), including a saved row that no longer reads. */
  broken: boolean;
  /**
   * CAPTCHA_PROVIDER is set but these variables are missing or not valid: the check is broken and email
   * sign-up is refused; the stored configuration (still shown and editable) applies only once CAPTCHA_PROVIDER is removed.
   */
  incomplete: string[];
  /** The variables that set the check, under the server. */
  serverVariables: string[];
  /** Every provider with values, stored or set by the server. */
  saved: BotCheckProviderView[];
  /** The instance's host, which the provider must be told. */
  host: string;
};

const viewOf = (id: ProviderId, raw: Readonly<Record<string, string>>): BotCheckProviderView => ({
  id,
  values: Object.fromEntries(
    providers[id].fields.filter((field) => field.kind !== 'secret').map((field) => [field.name, raw[field.name] ?? '']),
  ),
  secrets: providers[id].fields.filter((field) => field.kind === 'secret' && raw[field.name]).map((field) => field.name),
});

/** The admin view of the bot check; for an admin with two-factor only (adminReader). */
export async function botCheckAdmin(
  viewer: ActingPrincipal | null,
): Promise<{ ok: true; botCheck: BotCheckAdminView } | { ok: false; reason: RefusalReason }> {
  const q = db();
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  const { check, incomplete } = serverCheck();
  const [stored, status, { host }] = await Promise.all([readStored(q), botCheckStatus(), localHandles()]);
  const active = status === 'on';
  const broken = status === 'broken';
  if (check)
    return {
      ok: true,
      botCheck: {
        source: 'server',
        provider: check.id,
        enabled: true,
        active,
        broken,
        incomplete: [],
        serverVariables: [
          'CAPTCHA_PROVIDER',
          ...check.provider.fields.filter((field) => check.values[field.name]).map((field) => field.env),
        ],
        saved: [viewOf(check.id, check.values)],
        host,
      },
    };
  const provider = stored?.provider && isProviderId(stored.provider) ? stored.provider : null;
  return {
    ok: true,
    botCheck: {
      source: 'stored',
      provider,
      enabled: stored?.enabled ?? false,
      active,
      broken,
      incomplete,
      serverVariables: [],
      saved: providerIds.filter((id) => stored?.keys[id]).map((id) => viewOf(id, stored?.keys[id] ?? {})),
      host,
    },
  };
}

/**
 * What the admin's form sends. Save: the chosen provider (null for none), the switch, and the values of
 * the fields the form showed: a field left out keeps its stored value, an empty secret keeps the saved one,
 * and an empty choice is its initial value. `previous`: what happens to the keys of the provider chosen before
 * when another is chosen. Remove: one provider's keys go, and the check goes off if it was that provider's.
 */
export type BotCheckChange =
  | {
      kind: 'save';
      provider: ProviderId | null;
      enabled: boolean;
      values: Readonly<Record<string, string>>;
      previous: 'keep' | 'remove';
    }
  | { kind: 'remove'; provider: ProviderId };

type Raw = Record<string, string>;

/** The chosen provider's values after a save, secrets sealed, or the fields it refuses. */
async function merged(
  id: ProviderId,
  change: Extract<BotCheckChange, { kind: 'save' }>,
  before: Readonly<Raw>,
): Promise<{ raw: Raw; invalid: string[] }> {
  const provider = providers[id];
  const invalid: string[] = [];
  /** Each field's value in clear: what was typed, or what is stored for a field left out or an empty secret. */
  const plain: Raw = {};
  const typedSecrets: Raw = {};
  for (const field of provider.fields) {
    const typed = change.values[field.name]?.trim();
    if (typed !== undefined && !allows(field, typed)) invalid.push(field.name);
    if (field.kind === 'secret' && typed) typedSecrets[field.name] = typed;
    plain[field.name] = typed === undefined || (field.kind === 'secret' && typed === '') ? (before[field.name] ?? '') : typed;
  }
  if (change.enabled) for (const name of missing(provider, plain)) if (!invalid.includes(name)) invalid.push(name);
  if (invalid.length > 0) return { raw: {}, invalid };
  const raw: Raw = {};
  for (const [name, value] of Object.entries(plain)) {
    const typed = typedSecrets[name];
    if (typed) raw[name] = await seal(id, name, typed);
    else if (value) raw[name] = value;
  }
  return { raw, invalid };
}

type Change = { before: unknown; after: unknown };

/** The modlog's changes between two stored states: choices as they are, keys and secrets only as none, saved or replaced. */
function changesBetween(before: Stored | null, after: Stored | null): Record<string, Change> {
  const changes: Record<string, Change> = {};
  if ((before?.provider ?? null) !== (after?.provider ?? null))
    changes['bot_check.provider'] = { before: before?.provider ?? 'none', after: after?.provider ?? 'none' };
  if ((before?.enabled ?? false) !== (after?.enabled ?? false))
    changes['bot_check.enabled'] = { before: before?.enabled ?? false, after: after?.enabled ?? false };
  for (const id of providerIds)
    for (const field of providers[id].fields) {
      const was = before?.keys[id]?.[field.name] ?? '';
      const now = after?.keys[id]?.[field.name] ?? '';
      if (was === now) continue;
      changes[`bot_check.${id}.${field.name}`] =
        field.kind === 'choice' || field.kind === 'number'
          ? { before: was || 'none', after: now || 'none' }
          : { before: was ? 'saved' : 'none', after: !now ? 'none' : was ? 'replaced' : 'saved' };
    }
  return changes;
}

/**
 * Saves or removes under one lock: one row, so two admins saving at once cannot mix values. Writes nothing
 * when the save is refused (`invalid` names the fields) or changes nothing. A change writes one modlog row
 * (settings.update, not public) whose `changes` name the provider, the switch and the choices before and
 * after, and every key and secret only as saved, replaced or none; and settings.bot_check_changed.
 */
export const changeBotCheck = defineMutation({
  action: 'settings.update',
  emits: ['settings.bot_check_changed'],
  recheck: true,
  async run(t, grant, input: BotCheckChange): Promise<{ invalid: string[]; changed: boolean }> {
    // The target comes from the grant: a settings.update grant for any other keys does not reach this row.
    if (grant.subject.keys.length !== 1 || grant.subject.keys[0] !== ROW)
      throw new TypeError(`changeBotCheck needs a grant for ${ROW} alone`);
    await t.db.execute(sql`select pg_advisory_xact_lock(hashtext(${ROW}))`);
    const row = await readRow(t.db);
    // A damaged row is read as none, and any save or remove replaces it, so an admin can always fix a broken check.
    const stored = row === 'damaged' ? null : row;
    const keys: Record<string, Raw> = { ...stored?.keys };
    let next: Stored;
    if (input.kind === 'remove') {
      delete keys[input.provider];
      const was = stored?.provider === input.provider;
      next = { provider: stored?.provider ?? null, enabled: was ? false : (stored?.enabled ?? false), keys };
    } else {
      if (input.provider) {
        const { raw, invalid } = await merged(input.provider, input, keys[input.provider] ?? {});
        if (invalid.length > 0) return { invalid, changed: false };
        if (Object.keys(raw).length > 0) keys[input.provider] = raw;
        else delete keys[input.provider];
      }
      const before = stored?.provider;
      if (input.previous === 'remove' && before && before !== input.provider) delete keys[before];
      next = { provider: input.provider, enabled: input.provider ? input.enabled : false, keys };
    }
    const changes = changesBetween(stored, next);
    if (row === 'damaged') changes['bot_check'] = { before: 'unreadable', after: 'replaced' };
    if (Object.keys(changes).length === 0) return { invalid: [], changed: false };
    if (!next.provider && Object.keys(next.keys).length === 0) await t.db.delete(siteSettings).where(eq(siteSettings.key, ROW));
    else
      await t.db
        .insert(siteSettings)
        .values({ key: ROW, value: next, updatedBy: grant.actorId })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value: next, updatedBy: grant.actorId, updatedAt: sql`now()` } });
    const modlogId = await writeModlog(t.db, grant, { community: null, target: null, reason: null, details: { public: false, changes } });
    await t.emit({ type: 'settings.bot_check_changed', v: 1, actorId: grant.actorId, modlogId });
    return { invalid: [], changed: true };
  },
});

/**
 * changeBotCheck for web: authorize first (an admin whose session passed two-factor, as every admin write),
 * then refuse while the server variables set the check (settings.invalid, no field).
 */
export async function changeBotCheckAs(
  principal: Principal,
  change: BotCheckChange,
): Promise<{ ok: true; changed: boolean } | { ok: false; reason: RefusalReason; fields: string[] }> {
  const decision = await authorize('settings.update', principal, { keys: [ROW] });
  if (!decision.ok) return { ...decision, fields: [] };
  if (serverCheck().check) return { ok: false, reason: 'settings.invalid', fields: [] };
  const result = await refusedAsResult(() => changeBotCheck(decision.grant, change));
  if (!result.ok) return { ...result, fields: [] };
  if (result.invalid.length > 0) return { ok: false, reason: 'settings.invalid', fields: result.invalid };
  return { ok: true, changed: result.changed };
}

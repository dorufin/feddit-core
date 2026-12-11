import { createHash } from 'node:crypto';

// The API's own limits, in memory per process (one web replica): request budgets in fixed
// five-minute windows, handler slots of the API's own (apart from the page renders'), and a bound
// on token lookups. Action budgets (comments, reports, ...) are core's Postgres throttles, shared
// with the web forms.
//
// A request with a valid token counts against its owner's account, so every token of one account
// draws on one budget and one share of the handler slots, and never against its address, so
// other callers behind the same address (or the same proxy, when FEDDIT_CORE_TRUSTED_PROXY is wrong)
// cannot spend it. Requests without a valid token (the tokenless operations, failed
// authentication) count against the client's address.

export const budgets = {
  account: { limit: 300, windowSeconds: 300 },
  address: { limit: 60, windowSeconds: 300 },
} as const;
export type BudgetKind = keyof typeof budgets;

/**
 * Handler slots: `running` handlers at once, `queued` more waiting up to `waitMs`. One caller (an
 * account, or an address for requests without a valid token) has at most `perCaller` running or waiting, so
 * it never holds more than that share of either.
 */
export const cap = { running: 4, queued: 16, waitMs: 2000, perCaller: 2 } as const;

/**
 * Lookups of a bearer value not seen valid in the last `rememberMs`: `running` at once, apart
 * from the handler slots and with no queue. A value seen valid skips the bound but is still
 * looked up: the record only says which lookups may skip it, never who the caller is.
 */
export const lookups = { running: 4, rememberMs: 60_000 } as const;

/** How long the api.enabled switch is trusted before it is read again. */
export const SWITCH_TTL_MS = 5000;

/** The most keys each in-memory record holds (budget windows, tokens seen valid). */
export const maxKeys = 10_000;

type Window = { start: number; used: number };
type State = {
  windows: Map<string, Window>;
  running: number;
  queue: (() => void)[];
  /** Handlers running or waiting, per caller; a caller at none is deleted. */
  callers: Map<string, number>;
  lookups: number;
  /** Hashes of bearer values seen valid, with when the record ends; oldest first. */
  valid: Map<string, number>;
  enabled?: { value: Promise<boolean>; until: number };
};

// On globalThis because the web build can hold two copies of a module.
const holder = globalThis as { __fedditCoreApiLimits?: State };
const state = (): State =>
  (holder.__fedditCoreApiLimits ??= { windows: new Map(), running: 0, queue: [], callers: new Map(), lookups: 0, valid: new Map() });

/** Forgets every window and waiter (tests). */
export function resetLimits(): void {
  delete holder.__fedditCoreApiLimits;
}

/** Where a budget stands after a request, for the RateLimit headers. */
export type BudgetState = { kind: BudgetKind; allowed: boolean; remaining: number; resetSeconds: number };

function windowOf(key: string, kind: BudgetKind, now: number): Window {
  const { windows } = state();
  const current = windows.get(key);
  const window = current && now - current.start < budgets[kind].windowSeconds * 1000 ? current : { start: now, used: 0 };
  // Most recent last, so past the cap the oldest key is forgotten (which only loosens its count).
  windows.delete(key);
  windows.set(key, window);
  if (windows.size > maxKeys) windows.delete(windows.keys().next().value!);
  return window;
}

function stateOf(kind: BudgetKind, window: Window, now: number): BudgetState {
  const { limit, windowSeconds } = budgets[kind];
  return {
    kind,
    allowed: window.used <= limit,
    remaining: Math.max(0, limit - window.used),
    resetSeconds: Math.max(1, Math.ceil((window.start + windowSeconds * 1000 - now) / 1000)),
  };
}

/** Counts one request against `key`; a refused one counts too, so hammering stays refused. */
export function spend(kind: BudgetKind, key: string, now = Date.now()): BudgetState {
  const window = windowOf(`${kind}:${key}`, kind, now);
  window.used += 1;
  return stateOf(kind, window, now);
}

/** Where `key` stands without counting (a preflight, a disabled API). */
export function peek(kind: BudgetKind, key: string, now = Date.now()): BudgetState {
  const window = state().windows.get(`${kind}:${key}`);
  const live = window && now - window.start < budgets[kind].windowSeconds * 1000 ? window : { start: now, used: 0 };
  return { ...stateOf(kind, live, now), allowed: true };
}

/**
 * A handler slot for `caller`: at once while fewer than `cap.running` run, else after waiting in
 * line up to `cap.waitMs`. Null when the caller already has its share running or waiting, when
 * the line is full, or when the wait ran out. The caller releases the slot in a finally.
 */
export async function acquireSlot(caller: string): Promise<(() => void) | null> {
  const s = state();
  const held = s.callers.get(caller) ?? 0;
  if (held >= cap.perCaller || (s.running >= cap.running && s.queue.length >= cap.queued)) return null;
  s.callers.set(caller, held + 1);
  const leave = () => {
    const left = (s.callers.get(caller) ?? 1) - 1;
    if (left > 0) s.callers.set(caller, left);
    else s.callers.delete(caller);
  };
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    leave();
    const next = s.queue.shift();
    if (next) next();
    else s.running -= 1;
  };
  if (s.running < cap.running) {
    s.running += 1;
    return release;
  }
  return new Promise((resolve) => {
    // A slot handed over keeps `running` as it is: the releasing request's place passes to this one.
    const take = () => {
      clearTimeout(timer);
      resolve(release);
    };
    const timer = setTimeout(() => {
      const index = s.queue.indexOf(take);
      if (index >= 0) s.queue.splice(index, 1);
      leave();
      resolve(null);
    }, cap.waitMs);
    s.queue.push(take);
  });
}

// Keyed by a hash, so the record never holds a bearer value itself.
const hashOf = (bearer: string) => createHash('sha256').update(bearer).digest('base64url');

/**
 * A permit to look `bearer` up: at once when it was seen valid within `lookups.rememberMs`, else
 * one of `lookups.running`. Null when none is free. The caller releases it in a finally.
 */
export function lookupPermit(bearer: string, now = Date.now()): (() => void) | null {
  const s = state();
  const hash = hashOf(bearer);
  const until = s.valid.get(hash);
  if (until !== undefined && until > now) return () => {};
  if (until !== undefined) s.valid.delete(hash);
  if (s.lookups >= lookups.running) return null;
  s.lookups += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    s.lookups -= 1;
  };
}

/** Records what the lookup of `bearer` found: valid for `lookups.rememberMs`, or forgotten at once. */
export function recordLookup(bearer: string, valid: boolean, now = Date.now()): void {
  const { valid: record } = state();
  const hash = hashOf(bearer);
  record.delete(hash);
  if (!valid) return;
  record.set(hash, now + lookups.rememberMs);
  if (record.size > maxKeys) record.delete(record.keys().next().value!);
}

/** The api.enabled switch, read through `read` at most once per SWITCH_TTL_MS; a failed read is not kept. */
export function apiEnabled(read: () => Promise<boolean>, now = Date.now()): Promise<boolean> {
  const s = state();
  if (s.enabled && s.enabled.until > now) return s.enabled.value;
  const value = read();
  const entry = { value, until: now + SWITCH_TTL_MS };
  s.enabled = entry;
  value.catch(() => {
    if (s.enabled === entry) delete s.enabled;
  });
  return value;
}

// The API's own limits, in memory per process (one web replica): request budgets in fixed
// five-minute windows, and a concurrency cap of its own, apart from the page renders'. Action
// budgets (comments, reports, ...) are core's Postgres throttles, shared with the web forms.
//
// A valid token counts only against its own budget, never its address's, so other callers
// behind the same address (or the same proxy, when FEDDIT_CORE_TRUSTED_PROXY is wrong) cannot spend
// it. Requests without a valid token (the tokenless operations, failed authentication) count
// against the client's address.

export const budgets = {
  token: { limit: 300, windowSeconds: 300 },
  address: { limit: 60, windowSeconds: 300 },
} as const;
export type BudgetKind = keyof typeof budgets;

export const cap = { running: 4, queued: 16, waitMs: 2000 } as const;

const maxKeys = 10_000;

type Window = { start: number; used: number };
type State = { windows: Map<string, Window>; running: number; queue: (() => void)[] };

// On globalThis because the web build can hold two copies of a module.
const holder = globalThis as { __fedditCoreApiLimits?: State };
const state = (): State => (holder.__fedditCoreApiLimits ??= { windows: new Map(), running: 0, queue: [] });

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
 * A slot among the running requests: at once while fewer than `cap.running` run, else after
 * waiting in line up to `cap.waitMs`. Null when the line is full or the wait ran out. The
 * caller releases the slot in a finally.
 */
export async function acquireSlot(): Promise<(() => void) | null> {
  const s = state();
  const release = () => {
    const next = s.queue.shift();
    if (next) next();
    else s.running -= 1;
  };
  if (s.running < cap.running) {
    s.running += 1;
    return release;
  }
  if (s.queue.length >= cap.queued) return null;
  return new Promise((resolve) => {
    // A slot handed over keeps `running` as it is: the releasing request's place passes to this one.
    const take = () => {
      clearTimeout(timer);
      resolve(release);
    };
    const timer = setTimeout(() => {
      const index = s.queue.indexOf(take);
      if (index >= 0) s.queue.splice(index, 1);
      resolve(null);
    }, cap.waitMs);
    s.queue.push(take);
  });
}

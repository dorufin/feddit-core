import { attempt, budgets } from '@feddit-core/core/identity/throttle';
import { countPost } from '@feddit-core/core/posts/limit';
import { spendPost } from './limits.ts';
import type { ApiCaller } from './operation.ts';
import { refuse } from './problem.ts';

// Action budgets: core's Postgres throttles, spent per account exactly as the web forms spend
// them (keyed by the actor), so the API and the website draw on one budget. Only the scopes
// the forms spend per account before a write; community creation is counted inside core
// (communities/create.ts), so an operation never spends it again. Creating a post also counts
// against the site's post limit (core posts/limit.ts), the one the website's composer counts, and
// spends an allowance of the API's own, in memory (limits.ts postBudget).

export type ActionBudget = 'comment' | 'report' | 'link-preview' | 'resolve';

/** Spends one of `scope` for the caller, or refuses 429 rate.limited with Retry-After (the window's length: the throttle keeps no reset time). */
export async function spendActionBudget(caller: ApiCaller, scope: ActionBudget): Promise<void> {
  if ((await attempt(scope, { id: caller.principal.actorId })).allowed) return;
  refuse('rate.limited', { headers: { 'retry-after': String(budgets[scope].id?.seconds ?? 60) } });
}

/** Spends one of the caller's posts created through the API (limits.ts postBudget), or refuses 429 rate.limited with Retry-After. */
export function spendPostBudget(caller: ApiCaller): void {
  const spent = spendPost(caller.userId);
  if (!spent.allowed) refuse('rate.limited', { headers: { 'retry-after': String(spent.retryAfter) } });
}

/**
 * Counts one new post against the site's post limit (core posts/limit.ts), shared with the website's composer, or
 * refuses 429 rate.limited with Retry-After: the seconds until the next post can be made. Gives back the refund
 * for a post that is not made in the end.
 */
export async function countSitePost(caller: ApiCaller): Promise<() => Promise<void>> {
  const counted = await countPost(caller.principal.actorId);
  if (!counted.ok) refuse('rate.limited', { headers: { 'retry-after': String(Math.max(1, counted.secondsLeft)) } });
  return counted.refund;
}

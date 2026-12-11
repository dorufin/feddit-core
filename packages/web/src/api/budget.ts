import { attempt, budgets } from '@feddit-core/core/identity/throttle';
import type { ApiCaller } from './operation.ts';
import { refuse } from './problem.ts';

// Action budgets: core's Postgres throttles, spent per account exactly as the web forms spend
// them (keyed by the actor), so the API and the website draw on one budget. Only the scopes
// the forms spend per account before a write; community creation is counted inside core
// (communities/create.ts), so an operation never spends it again.

export type ActionBudget = 'comment' | 'report' | 'link-preview' | 'resolve';

/** Spends one of `scope` for the caller, or refuses 429 rate.limited with Retry-After (the window's length: the throttle keeps no reset time). */
export async function spendActionBudget(caller: ApiCaller, scope: ActionBudget): Promise<void> {
  if ((await attempt(scope, { id: caller.principal.actorId })).allowed) return;
  refuse('rate.limited', { headers: { 'retry-after': String(budgets[scope].id?.seconds ?? 60) } });
}

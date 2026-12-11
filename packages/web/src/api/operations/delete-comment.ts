import { deleteCommentAs } from '@feddit-core/core/comments/actions';
import { Id } from '@feddit-core/schema/api/wire';
import { type } from 'arktype';
import { spendActionBudget } from '../budget.ts';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'DELETE',
  path: '/comments/{id}',
  scope: 'comments:write',
  summary: "Delete one's own comment; its replies stay in place (this spends the comment budget).",
  params: type({ '+': 'reject', id: Id }),
  status: 204,
  handle: async ({ caller, params }) => {
    await spendActionBudget(caller, 'comment');
    unwrap(await deleteCommentAs(caller.principal, params.id));
  },
});

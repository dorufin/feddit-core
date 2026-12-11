import { createReportAs } from '@feddit-core/core/reports/actions';
import { NewReport, ReportFiled } from '@feddit-core/schema/api/reports';
import { spendActionBudget } from '../budget.ts';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { lineFeeds } from './_write-input.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/reports',
  scope: 'reports:write',
  summary:
    "Report a post, a comment, a person or a community with one of the website form's categories (this spends the report budget the form spends). Answers the case number.",
  body: NewReport,
  status: 201,
  response: ReportFiled,
  handle: async ({ caller, body }) => {
    await spendActionBudget(caller, 'report');
    const { number } = unwrap(
      await createReportAs(caller.principal, {
        target: body.target,
        category: body.category,
        forward: body.forward ?? false,
        details: lineFeeds(body.details ?? ''),
      }),
    );
    return { number };
  },
});

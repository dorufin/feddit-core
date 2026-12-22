import { defineJob } from '@feddit-core/core/outbox/jobs';
import { addDue } from './run.ts';

// Adds the communities of the admins' lists to Home (run.ts). Often, since an admin is watching; a run with
// nothing due reads the federation switch and makes one claim, a short transaction that finds no line by the
// index of due ones. Every worker may run it: a line is claimed under a lease.
export const job = defineJob({
  name: 'federation.home_add',
  everyMs: 2_000,
  run: async (signal) => {
    await addDue({ signal });
  },
});

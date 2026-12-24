import { defineJob } from '../outbox/jobs.ts';
import { fillLinkKeys } from './fill.ts';

// Puts the keys of posts' links right (fill.ts): a pass as the worker starts, then one a day, which reads the table and as
// a rule writes nothing. Safe with two workers at once.
export const job = defineJob({
  name: 'links.fill_keys',
  everyMs: 24 * 60 * 60_000,
  run: async (signal) => {
    const filled = await fillLinkKeys({ signal });
    if (filled > 0) console.log(`links: put right the link key of ${filled} posts`);
  },
});

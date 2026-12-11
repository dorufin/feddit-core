import { listSiteBans } from '@feddit-core/core/bans/read';
import { siteBanAs } from '@feddit-core/core/bans/service';
import { localHandles } from '@feddit-core/core/identity/handles';
import { SiteBan, SiteBanBody } from '@feddit-core/schema/api/admin-bans';
import { defineOperation } from '../operation.ts';
import { refuse, unwrap } from '../problem.ts';
import { siteBan } from './_admin-bans.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/bans',
  scope: 'admin:bans',
  summary: 'Ban a person or bot from the site, with a reason, an optional expiry and optionally removing their content.',
  body: SiteBanBody,
  status: 201,
  response: SiteBan,
  handle: async ({ caller, body }) => {
    // Core throws on an expiry that has passed or is no date (the pattern lets 2026-13-01 through); the form offers only future days.
    if (body.expiresAt && !(Date.parse(body.expiresAt) > Date.now()))
      refuse('form.invalid', { errors: [{ path: 'body.expiresAt', message: 'must be a date in the future' }] });
    unwrap(
      await siteBanAs(caller.principal, body.person, {
        reason: body.reason.trim(),
        public: body.public ?? false,
        expiresAt: body.expiresAt ?? null,
        removeContent: body.removeContent ?? false,
      }),
    );
    const [listed, { host }] = await Promise.all([listSiteBans(caller.principal), localHandles()]);
    const row = unwrap(listed).bans.find((ban) => ban.person.id === body.person);
    if (!row) refuse('target.not_found');
    return siteBan(row, host);
  },
});

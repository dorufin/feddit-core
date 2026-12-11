import { finishGoogle } from '@feddit-core/core/identity/google';
import { localHandles } from '@feddit-core/core/identity/handles';
import { createFileRoute } from '@tanstack/react-router';
import { formSession, safeRedirect } from '../../../server/auth.ts';
import { afterProof } from '../-proven.ts';

// Google's return (core googleReturnPath, the redirect URI registered with Google): a top-level GET from
// Google's site, which the SameSite=Lax google_state cookie still comes with. A sign-in trip ends signed in (or
// at the two-factor step), at Finish your account, or at the Google page with what went wrong; a link trip from
// settings goes back to the address it named. Always a 303: nothing here renders.
export const Route = createFileRoute('/auth/google/return')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const query = {
          state: url.searchParams.get('state') ?? undefined,
          code: url.searchParams.get('code') ?? undefined,
          error: url.searchParams.get('error') ?? undefined,
        };
        const { session, reply } = await formSession(request);
        const outcome = await finishGoogle({
          query,
          headers: request.headers,
          session: session && { userId: session.view.userId, sessionId: session.sessionId },
        });
        if (outcome.kind === 'linked')
          return reply({ redirect: safeRedirect(outcome.redirect ?? undefined, (await localHandles()).origin), cookies: outcome.cookies });
        if (outcome.kind === 'refused') return reply({ error: outcome.reason, back: '/auth/google', cookies: outcome.cookies });
        return afterProof(request, outcome, '/auth/google');
      },
    },
  },
});

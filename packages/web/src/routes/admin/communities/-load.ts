import { takeFlash } from '@feddit-core/core/identity/flash';
import { Uuid } from '@feddit-core/schema/ids';
import { redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader, setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { pageSession, principalOf } from '../../../server/auth.ts';
import { input } from '../../../server/input.ts';
import { accessOf } from '../settings/-access.ts';
import { TYPED, Typed } from './-post.ts';
import { readAdding, readRow, readTab } from './-read.ts';
import { parseSeen } from './-seen.ts';
import { hrefOf, Search, viewOf } from './-shared.ts';

export const loadCommunities = createServerFn({ method: 'GET' })
  .validator(input(Search))
  .handler(async ({ data }) => {
    const session = await pageSession();
    const view = viewOf(data);
    if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: hrefOf(view) } });
    // Signed in but not an admin whose session passed two-factor: the denial copy, answered as a 403 (as the other admin tabs do).
    const access = accessOf(session);
    if (access !== 'ok') {
      setResponseStatus(403);
      return { access } as const;
    }
    const tab = await readTab(principalOf(session.view), view, data.job, parseSeen(getRequestHeader('cookie')));
    // Core checks admin standing again; a refusal here (two-factor turned off since) is the same denial.
    if (!tab) {
      setResponseStatus(403);
      return { access: 'not-admin' } as const;
    }
    // What was typed in a refused form, once, for the page it comes back to without scripts.
    const flash = data.add && data.error ? await takeFlash(session.sessionId, TYPED) : null;
    return { access, ...tab, typed: flash ? Typed.assert(JSON.parse(flash)) : null } as const;
  });

const One = input(type({ id: Uuid }));

/** One community as it is now, for its row after a change to it; null once it is gone. */
export const loadRow = createServerFn({ method: 'GET' })
  .validator(One)
  .handler(async ({ data }) => {
    const session = await pageSession();
    return session && readRow(principalOf(session.view), data.id);
  });

/** How a list being added stands now, for the page that follows it; null once it is gone. */
export const loadAdding = createServerFn({ method: 'GET' })
  .validator(One)
  .handler(async ({ data }) => {
    const session = await pageSession();
    return session && readAdding(principalOf(session.view), data.id);
  });

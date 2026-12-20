import { changeSidebarAs, sidebarAdmin } from '@feddit-core/core/settings/sidebar';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { pageSession, principalOf, sameOrigin } from '../../server/auth.ts';
import { input } from '../../server/input.ts';

/**
 * Saves the sidebar's layout, or with `layout` null restores the default (core settings/sidebar.ts), for an admin
 * whose session passed two-factor: the layout is checked there, after the admin is. Answers with what it did or the
 * refusal, never a throw; a cross-site or signed-out call is `auth.required`.
 */
export const saveSidebarLayout = createServerFn({ method: 'POST' })
  .validator(input(type({ layout: 'unknown' })))
  .handler(async ({ data }) => {
    const session = sameOrigin(getRequest()) ? await pageSession() : null;
    if (!session) return { ok: false, reason: 'auth.required' } as const;
    return changeSidebarAs(principalOf(session.view), data.layout);
  });

/** The stored layout (null for the default) for the sidebar's own editor, for an admin whose session passed two-factor. */
export const loadSidebarLayout = createServerFn({ method: 'GET' }).handler(async () => {
  const session = sameOrigin(getRequest()) ? await pageSession() : null;
  if (!session) return { ok: false, reason: 'auth.required' } as const;
  return sidebarAdmin(principalOf(session.view));
});

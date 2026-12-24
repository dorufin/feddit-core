import { readCustomPage, type CustomPageRow } from '@feddit-core/core/custom-pages/read';
import { deleteCustomPageAs, publishCustomPageAs, saveCustomPageAs, unpublishCustomPageAs } from '@feddit-core/core/custom-pages/write';
import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { customPageShown } from '@feddit-core/schema/custom-pages';
import type { RefusalReason } from '@feddit-core/schema/refusal';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { pageSession, principalOf, sameOrigin } from '../../../../server/auth.ts';
import { input } from '../../../../server/input.ts';
import { accessOf } from '../../settings/-access.ts';

// The editor's writes (core custom-pages/write.ts), each for an admin whose session passed two-factor, which core
// checks again. They answer with the page as it stands or the refusal, never a throw; a cross-site or signed-out call
// is auth.required.

export type Saved =
  | { ok: true; page: CustomPageRow }
  /** `page`: how it stands now, where the refusal left something to know: a draft saved but not published, or someone else's save. */
  | { ok: false; reason: RefusalReason; page?: CustomPageRow };

async function adminPrincipal(): Promise<ActingPrincipal | null> {
  const session = sameOrigin(getRequest()) ? await pageSession() : null;
  return session && accessOf(session) === 'ok' ? principalOf(session.view) : null;
}
const signedOut = { ok: false, reason: 'auth.required' } as const;

async function stands(principal: ActingPrincipal, id: string): Promise<Saved> {
  const read = await readCustomPage(principal, id);
  if (!read.ok) return read;
  const { code: _code, ...page } = read.page;
  return { ok: true, page };
}
const refused = async (principal: ActingPrincipal, id: string, reason: RefusalReason): Promise<Saved> => {
  const now = await stands(principal, id);
  return { ok: false, reason, ...(now.ok && { page: now.page }) };
};

const Save = type({
  /** The page and the version the draft was made from; null makes a new page. */
  page: type({ id: 'string', version: 'number.integer' }).or('null'),
  draft: { title: 'string', address: 'string', shown: type.enumerated(...customPageShown), code: 'string' },
  publish: 'boolean',
});

/** Saves the draft, and with `publish` puts it live. */
export const saveCustomPage = createServerFn({ method: 'POST' })
  .validator(input(Save))
  .handler(async ({ data }): Promise<Saved> => {
    const principal = await adminPrincipal();
    if (!principal) return signedOut;
    const saved = await saveCustomPageAs(principal, data.page, data.draft);
    if (!saved.ok) return data.page ? refused(principal, data.page.id, saved.reason) : saved;
    if (data.publish) {
      const published = await publishCustomPageAs(principal, saved.id, saved.version);
      if (!published.ok) return refused(principal, saved.id, published.reason);
    }
    return stands(principal, saved.id);
  });

export const unpublishCustomPage = createServerFn({ method: 'POST' })
  .validator(input(type({ id: 'string' })))
  .handler(async ({ data }): Promise<Saved> => {
    const principal = await adminPrincipal();
    if (!principal) return signedOut;
    const done = await unpublishCustomPageAs(principal, data.id);
    return done.ok ? stands(principal, data.id) : done;
  });

export const deleteCustomPage = createServerFn({ method: 'POST' })
  .validator(input(type({ id: 'string' })))
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; reason: RefusalReason }> => {
    const principal = await adminPrincipal();
    if (!principal) return signedOut;
    const done = await deleteCustomPageAs(principal, data.id);
    return done.ok ? { ok: true } : done;
  });

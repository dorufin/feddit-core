import { authorize } from '@feddit-core/core/authz/authorize';
import { clearSiteImageAs, setSiteImageAs, siteImagesKey } from '@feddit-core/core/settings/site-images';
import type { RefusalReason } from '@feddit-core/schema/refusal';
import { siteImageMaxBytes } from '@feddit-core/schema/site-images';
import { createFileRoute } from '@tanstack/react-router';
import { forbidden, formSession, principalOf, sameOrigin, wantsJson } from '../../../../server/auth.ts';
import { readCappedForm } from '../../../../server/capped-form.ts';
import { isSiteImageSlot } from '../-site-image-words.ts';

// POST /admin/settings/images/<slot>: one of the site's own pictures (-site-images.tsx), set from the multipart field
// `picture`, or emptied with `intent=remove`. The slot is in the address, so a body too large to read still has a field
// to be refused at. Hydrated, the answer is JSON, { ok } or { error }; a plain form gets a 303 back to the field, with
// ?saved=<slot>, or ?form=<slot>&error=<reason>.

const settings = '/admin/settings';
/** What the form may weigh beyond the picture: its boundaries, headers and the file's name. */
const formBytes = 16 * 1024;

type Refusal = RefusalReason | 'form.invalid';

export const Route = createFileRoute('/admin/settings/images/$slot')({
  server: {
    handlers: {
      POST: async ({ request, params: { slot } }) => {
        if (!sameOrigin(request)) return forbidden();
        if (!isSiteImageSlot(slot)) return new Response('not found\n', { status: 404, headers: { 'content-type': 'text/plain' } });
        const { session } = await formSession(request);
        const answer = (error?: Refusal) => {
          const headers = new Headers();
          for (const cookie of session?.setCookies ?? []) headers.append('set-cookie', cookie);
          if (wantsJson(request)) return Response.json(error ? { error } : { ok: true }, { status: error ? 400 : 200, headers });
          const search = new URLSearchParams(error ? { form: slot, error } : { saved: slot });
          headers.set(
            'location',
            error === 'auth.required' ? `/auth/sign-in?redirect=${encodeURIComponent(settings)}` : `${settings}?${search}#image-${slot}`,
          );
          return new Response(null, { status: 303, headers });
        };
        if (!session) return answer('auth.required');
        const principal = principalOf(session.view);
        // Decided before the body is read, so nobody but an admin can have the server hold a file. The service decides again.
        const decision = await authorize('settings.update', principal, { keys: [siteImagesKey] });
        if (!decision.ok) return answer(decision.reason);
        const read = await readCappedForm(request, siteImageMaxBytes + formBytes);
        if (!read.ok) return answer(read.reason === 'too_large' ? 'site_image.too_large' : 'form.invalid');
        if (read.form.get('intent') === 'remove') {
          const cleared = await clearSiteImageAs(principal, slot);
          return answer(cleared.ok ? undefined : cleared.reason);
        }
        const picture = read.form.get('picture');
        if (!(picture instanceof File) || picture.name === '') return answer('form.invalid');
        const set = await setSiteImageAs(principal, slot, new Uint8Array(await picture.arrayBuffer()));
        return answer(set.ok ? undefined : set.reason);
      },
    },
  },
});

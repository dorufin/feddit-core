import { createSiteAccountAs, readSiteAccount } from '@feddit-core/core/home/account';
import { requestAddAs } from '@feddit-core/core/home/adds';
import { maxLines, parseList } from '@feddit-core/core/home/list';
import { joinAgainAs, putOnHomeAs, takeOffHomeAs } from '@feddit-core/core/home/service';
import { localHandles } from '@feddit-core/core/identity/handles';
import { putFlash } from '@feddit-core/core/identity/flash';
import type { Result } from '@feddit-core/core/identity/result';
import { updateSettingsAs } from '@feddit-core/core/settings/write';
import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { forbidden, formSession, principalOf, readForm, safeRedirect, sameOrigin } from '../../../server/auth.ts';
import { adminPaths } from '../../../shell/paths.ts';
import { reply, wantsJson } from '../../c/-reply.ts';
import { seenCookie } from './-seen.ts';
import { hrefOf, Search, viewOf } from './-shared.ts';

// POST /admin/communities: what Home shows, one community on or off it or asked to join again, and a list to add. (Remove and Restore post
// to the community's own page, c/-intents.ts.) `back` is the view the form was on: without scripts a 303 back to it,
// with ?error=<reason> on a refusal; once hydrated the form posts by fetch and reads { ok } or { error }.

const Body = type({ intent: "'shows'", shows: "'everything' | 'chosen'" })
  .or({ intent: "'put' | 'off' | 'join'", community: Uuid })
  .or({ intent: "'seen'", list: Uuid })
  .or({ intent: "'add'", addresses: 'string <= 200000', 'account?': 'string <= 300' });

const acts = { put: putOnHomeAs, off: takeOffHomeAs, join: joinAgainAs } as const;

/** The flash that carries a refused list back to the page, once: too long for an address. */
export const TYPED = 'add-communities';
export const Typed = type({ addresses: 'string', account: 'string' });

/**
 * Queues a pasted list, first making the site account under `name` where there is none. The list is read before
 * that: the account's name stays for good, so a list with no address in it makes none.
 */
async function add(principal: ActingPrincipal, addresses: string, name: string): Promise<Result<{ addId: Uuid }>> {
  const site = await readSiteAccount(principal);
  if (!site.ok) return site;
  const lines = parseList(addresses);
  if (!lines.some(({ host }) => host)) return { ok: false, reason: 'home.list_empty' };
  if (lines.length > maxLines) return { ok: false, reason: 'home.list_too_long' };
  if (!site.account) {
    const made = await createSiteAccountAs(principal, name.trim());
    // Another admin made it meanwhile: that one joins them.
    if (!made.ok && made.reason !== 'site_account.exists') return made;
  }
  return requestAddAs(principal, addresses);
}

export async function handleCommunitiesPost(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return forbidden();
  const { session } = await formSession(request);
  const form = await readForm(request);
  // The way back is a view of this tab, without what was open on it.
  const from = safeRedirect(form.back, new URL(request.url).origin);
  const search = Search(from.startsWith(`${adminPaths.communities}?`) ? Object.fromEntries(new URLSearchParams(from.split('?')[1])) : {});
  const view = viewOf(search instanceof type.errors ? {} : search);
  const back = hrefOf(view);
  if (!session) {
    if (wantsJson(request)) return reply(request, [], { ok: false, reason: 'auth.required' }, back);
    return new Response(null, { status: 303, headers: { location: `/auth/sign-in?redirect=${encodeURIComponent(back)}` } });
  }
  const { setCookies: cookies } = session;
  const principal = principalOf(session.view);
  const body = Body(form);
  if (body instanceof type.errors) return reply(request, cookies, { ok: false, reason: 'target.not_found' }, back);
  if (body.intent === 'shows') return reply(request, cookies, await updateSettingsAs(principal, { 'home.shows': body.shows }), back);
  if (body.intent === 'seen') {
    // Done without scripts; with them the page keeps it itself.
    const secure = (await localHandles()).origin.startsWith('https:');
    return reply(request, [...cookies, seenCookie(body.list, secure)], { ok: true }, back);
  }
  if (body.intent !== 'add') return reply(request, cookies, await acts[body.intent](principal, body.community), back);
  const { addresses, account = '' } = body;
  const added = await add(principal, addresses, account);
  if (added.ok) return reply(request, cookies, added, back, hrefOf(view, { job: added.addId }));
  if (!wantsJson(request)) await putFlash(session.sessionId, TYPED, JSON.stringify({ addresses, account }));
  return reply(request, cookies, added, hrefOf(view, { add: '1' }));
}

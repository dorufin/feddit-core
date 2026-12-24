import { customPageAddressForm, customPageAddressMax } from '@feddit-core/schema/custom-pages';
import { isPageSlug, type PageSlug } from '../pages/slugs.ts';
import { routeSegments } from './route-segments.gen.ts';

// Which addresses a custom page may have (`/<address>`). Pure, so the editor says it as the address is typed.
// `routeSegments` is written by `pnpm gen` from the web app's route tree and its public folder
// (packages/web/scripts/routes.ts), so a route added later is refused without an edit here.

/** First segments the server answers outside its routes: federation (federation/src/http.ts) and the build's own files. */
const answered = ['ap', 'actor', 'inbox', 'outbox', 'nodeinfo', 'assets'];

/** Kept for pages the site may have one day. */
const kept = ['app', 'blog', 'contact', 'docs', 'help', 'login', 'logout', 'search', 'signup', 'status', 'support'];

const reserved: ReadonlySet<string> = new Set([...routeSegments, ...answered, ...kept]);

export type AddressProblem = { kind: 'empty' | 'invalid' | 'reserved' } | { kind: 'built-in'; slug: PageSlug };

/** What is wrong with an address whatever other custom pages there are; null for one a page may have. */
export function addressProblem(address: string): AddressProblem | null {
  if (address === '') return { kind: 'empty' };
  if (isPageSlug(address)) return { kind: 'built-in', slug: address };
  if (reserved.has(address)) return { kind: 'reserved' };
  return address.length <= customPageAddressMax && customPageAddressForm.test(address) ? null : { kind: 'invalid' };
}

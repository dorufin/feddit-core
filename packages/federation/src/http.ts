// The federation side of HTTP, the only federation module web imports besides the consumer
// registry (lint rule web-federation-entry-points). G0 created it; lane FED-A owns it.

import { db, type Queryable } from '@feddit-core/core/db/read';
import { actors } from '@feddit-core/core/db/tables/actors';
import { and, eq } from 'drizzle-orm';
import { contentPageAnswer, localDocument, pageOf, withheldPage, type Served } from './actors/serve.ts';
import { localOrigin } from './federation.ts';
import { receiveInbound } from './inbound/receive.ts';
import { serveNodeInfo } from './nodeinfo/serve.ts';
import { serveWebFinger } from './webfinger/serve.ts';
import { errorLine } from '@feddit-core/core/error-line';

/** The software name and version NodeInfo reports, for web's API (its site summary and OpenAPI document). */
export { software } from './federation.ts';

/** PieFed's instance actor inbox; an inbox only where the stored instance actor's inbox is this URL (instanceInboxHere). */
const instanceActorInbox = /^\/actor\/inbox$/;

/** Paths federation always answers: ActivityPub endpoints, WebFinger and NodeInfo. */
const federationPaths = [
  /^\/ap\//,
  /^\/\.well-known\/(webfinger|nodeinfo)$/,
  /^\/nodeinfo\//,
  /^\/(inbox|outbox)$/,
  // The imported actors keep their /u/<name> and /c/<name> ids, so their collections sit below the page path.
  /^\/[uc]\/[^/]+\/(inbox|outbox|followers|featured|moderators)$/,
  // An imported PieFed instance actor keeps its id /actor, with its inbox and outbox below it.
  instanceActorInbox,
  /^\/actor\/outbox$/,
];
/** Every inbox: the shared one, a new actor's (below /ap/) and an imported actor's (below its page path). */
const inboxPaths = [/^\/inbox$/, /^\/ap\/[uc]\.[^/]+\/inbox$/, /^\/[uc]\/[^/]+\/inbox$/, instanceActorInbox];
/**
 * Pages that are also ActivityPub objects, chosen by Accept: the instance actor (at the root, or
 * at /actor when it was imported from PieFed, whose key /actor#main-key peers fetch to check our
 * signed requests), users, communities, and the pages of a post and of a comment, whose address is
 * what people copy into another server's search. An actor is served by its stored ap_id, so on a
 * fresh feddit-core /actor names nothing and the UI renders its not-found page.
 */
const pagePaths = [/^\/$/, /^\/actor$/, /^\/[uc]\/[^/]+$/, /^\/post\/[^/]+$/, /^\/post\/[^/]+\/comments\/[^/]+$/];
/**
 * The other way round: the ids of our posts, comments, people and communities, which other servers
 * link to. A browser is sent on to the page; everyone else gets the document. Activities and
 * collections have no page.
 */
const idPaths = [/^\/ap\/(post|comment)\/[^/]+$/, /^\/ap\/[uc]\.[^/]+$/];

const activityTypes = new Set(['application/activity+json', 'application/ld+json']);

/** The highest quality the Accept header gives ActivityPub JSON and HTML, each by name. q=0 means "not acceptable". */
function qualities(accept: string | null): { activity: number; html: number } {
  let activity = 0;
  let html = 0;
  for (const range of (accept ?? '').split(',')) {
    const [type = '', ...params] = range.split(';').map((part) => part.trim().toLowerCase());
    const q = params.find((param) => param.startsWith('q='));
    const quality = q ? Number(q.slice(2)) : 1;
    if (!Number.isFinite(quality)) continue;
    if (activityTypes.has(type)) activity = Math.max(activity, quality);
    if (type === 'text/html') html = Math.max(html, quality);
  }
  return { activity, html };
}

/** True when the Accept header prefers ActivityPub JSON to HTML. */
export function prefersActivityJson(accept: string | null): boolean {
  const { activity, html } = qualities(accept);
  return activity > 0 && activity >= html;
}

/** True when it names HTML and prefers it to ActivityPub JSON, as a browser does; a wildcard or no header names neither. */
export function prefersHtml(accept: string | null): boolean {
  const { activity, html } = qualities(accept);
  return html > activity;
}

const isPage = (pathname: string) => pagePaths.some((path) => path.test(pathname));

/** True for a path whose response depends on Accept (the bridge adds Vary: Accept). */
export function negotiatesByAccept(pathname: string): boolean {
  return isPage(pathname) || idPaths.some((path) => path.test(pathname));
}

/** True for requests the bridge hands to handleFederationRequest before any UI route. */
export function isFederationRequest(request: Request): boolean {
  const { pathname } = new URL(request.url);
  if (federationPaths.some((path) => path.test(pathname))) return true;
  return isPage(pathname) && prefersActivityJson(request.headers.get('accept'));
}

/** Seconds a peer waits before retrying when the database is out of reach. */
const retryAfterSeconds = 60;

const activityJson = 'application/activity+json; charset=utf-8';

/**
 * A document. Where the answer depends on Accept no shared cache may hold it: Cloudflare, for one,
 * keys on the address and not on Vary, and would hand it to a browser.
 */
function jsonResponse(pathname: string, { status, json }: Served): Response {
  const cacheControl = `${negotiatesByAccept(pathname) ? 'private' : 'public'}, max-age=60`;
  return new Response(JSON.stringify(json), { status, headers: { 'content-type': activityJson, 'cache-control': cacheControl } });
}

/** To the page of an object, or from a page to the object's own server. Never cached, for the same reason. */
const redirect = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });
const notFound = () => new Response('not found', { status: 404, headers: { 'cache-control': 'no-store' } });

/** What the server knows about the connection that the request itself does not carry. */
export type FederationContext = {
  /** The client's address as the server resolved it (web's clientIp). The inbox's admission counts by it, so it never depends on `request.ip`. */
  peer?: string;
};

/** Whether `inbox` is the stored inbox of this server's instance actor (an imported PieFed one's /actor/inbox). */
async function instanceInboxHere(q: Queryable, inbox: string): Promise<boolean> {
  const [row] = await q
    .select({ id: actors.id })
    .from(actors)
    .where(and(eq(actors.local, true), eq(actors.kind, 'Application'), eq(actors.inboxUrl, inbox)));
  return row !== undefined;
}

async function answer(request: Request, context: FederationContext): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;
  if (inboxPaths.some((path) => path.test(pathname))) {
    if (instanceActorInbox.test(pathname) && !(await instanceInboxHere(db(), `${await localOrigin()}${pathname}`))) {
      return notFound();
    }
    if (request.method === 'POST') return receiveInbound(request, { peer: context.peer });
    return new Response('inboxes take POST', { status: 405, headers: { Allow: 'POST' } });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    // A page path that is not ours to refuse: the UI decides what a POST to it means.
    if (isPage(pathname)) return null;
    return new Response('read only', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const origin = await localOrigin();
  if (pathname === '/.well-known/webfinger') return serveWebFinger(db(), origin, url);
  if (pathname === '/.well-known/nodeinfo' || pathname.startsWith('/nodeinfo/')) return serveNodeInfo(db(), origin, pathname);
  if (idPaths.some((path) => path.test(pathname)) && prefersHtml(request.headers.get('accept'))) {
    // Any row of ours has a page, a removed or deleted one too: the page decides what its reader may see.
    const page = await pageOf(db(), `${origin}${pathname}`);
    return page ? redirect(page) : notFound();
  }
  const content = await contentPageAnswer(db(), origin, pathname);
  if (content === 'withheld') return notFound();
  if (content) return 'location' in content ? redirect(content.location) : jsonResponse(pathname, content);
  const served = await localDocument(db(), origin, pathname);
  if (served) return jsonResponse(pathname, served);
  // A page path nobody here owns is the UI's to render (its own not-found page); the rest of
  // ours is plain: there is no such document. So is a removed community's, whose page is a 410.
  return isPage(pathname) && !(await withheldPage(db(), origin, pathname)) ? null : notFound();
}

/**
 * Answers a federation request: inbox POSTs go to the inbound pipeline, everything else is
 * read-only documents built from the database (WebFinger, NodeInfo, actors, collections,
 * posts, comments and activities). Null means "not mine": web then renders the UI route, so a
 * page path falls back to HTML. A failure we did not expect, a database outage for one, is a
 * 503 with Retry-After, the one error answer peers retry; it is never a 500, which peers read
 * as a broken server, and never a 410, which they read as a deleted actor.
 */
/** A federation path's endpoint as a fixed name, safe to log ("inbox", "webfinger", "document /u/"). */
export function federationEndpoint(pathname: string): string {
  if (inboxPaths.some((path) => path.test(pathname))) return 'inbox';
  if (pathname === '/.well-known/webfinger') return 'webfinger';
  if (pathname === '/.well-known/nodeinfo' || pathname.startsWith('/nodeinfo/')) return 'nodeinfo';
  const kind = /^\/(u|c|post|comment|ap|actor|activities)(?:\/|$)/.exec(pathname)?.[1];
  return kind ? `document /${kind}/` : 'document';
}

export async function handleFederationRequest(request: Request, context: FederationContext = {}): Promise<Response | null> {
  try {
    const response = await answer(request, context);
    // HEAD gets the headers of the GET and no body.
    if (response && request.method === 'HEAD') return new Response(null, { status: response.status, headers: response.headers });
    return response;
  } catch (error) {
    // The endpoint by its kind, never its path: /u/<name> is whatever the caller asked for.
    console.error(`federation: ${request.method} ${federationEndpoint(new URL(request.url).pathname)} failed: ${errorLine(error)}`);
    return new Response('try again later', { status: 503, headers: { 'Retry-After': String(retryAfterSeconds) } });
  }
}

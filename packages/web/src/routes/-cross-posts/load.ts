import type { Viewer } from '@feddit-core/core/posts/read';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { pageSession, sameOrigin } from '../../server/auth.ts';
import { input } from '../../server/input.ts';
import { createMarkdownRenderer } from '../../server/markdown.ts';
import { readsOnly } from '../../shell/kept-pages.ts';
import { alreadyThere, discussionsOf, type AlreadyThere, type Discussions } from './discussions.ts';

const viewerNow = async (): Promise<Viewer> => {
  const session = await pageSession();
  return session ? { actorId: session.view.actorId, siteRole: session.view.siteRole } : null;
};

/** The list, asked for as the button is about to open it. Wrapped, since a server function that returns a bare null is answered with a 500. */
export const loadCrossPosts = createServerFn({ method: 'GET' })
  .validator(input(type({ id: 'string' })))
  .handler(async ({ data }): Promise<{ found: Discussions | null }> => ({
    found: await discussionsOf(data.id, await viewerNow(), await createMarkdownRenderer()),
  }));

/** Asked while a post is written. A POST, so the address someone is writing about stays out of the server's own address. */
export const loadAlready = createServerFn({ method: 'POST' })
  .middleware([readsOnly])
  .validator(input(type({ url: 'string <= 2000' })))
  .handler(async ({ data }): Promise<AlreadyThere> => {
    const viewer = sameOrigin(getRequest()) ? await viewerNow() : null;
    return viewer ? alreadyThere(data.url, viewer) : { now: new Date().toISOString(), posts: {} };
  });

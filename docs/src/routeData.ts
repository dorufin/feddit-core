import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';

type SidebarEntry = StarlightRouteData['sidebar'][number];

/** A break opportunity: browsers do not wrap a path at its slashes, so long ones broke mid-word. */
const breakable = (path: string) => path.replaceAll('/', '/​');

/** The reference's operation links are labelled with their paths; give each a place to wrap after every slash. */
function wrapPaths(entries: SidebarEntry[]): void {
  for (const entry of entries) {
    if (entry.type === 'group') wrapPaths(entry.entries);
    else if (entry.href.includes('/api/reference/operations/') && entry.label.startsWith('/')) entry.label = breakable(entry.label);
  }
}

// The API is not in a release yet; the generated reference's landing has no page of its own to
// carry the note the guides open with, so it goes in the lead under its title (PageTitle.astro).
const releaseNote = 'This arrives in the next release of feddit-core.';

// Runs after starlight-openapi's middleware, which builds the reference's sidebar groups.
export const onRequest = defineRouteMiddleware(async (context, next) => {
  await next();
  const route = context.locals.starlightRoute;
  wrapPaths(route.sidebar);
  if (route.id.replace(/\/$/, '') === 'api/reference') route.entry.data.description = releaseNote;
});

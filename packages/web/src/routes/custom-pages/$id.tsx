import { createFileRoute, notFound } from '@tanstack/react-router';
import { framedCustomPage } from '../../server/custom-page.ts';

// /custom-pages/<id>: a live custom page's sealed document, for the frame its page at /<address> puts it in
// (server/custom-page.ts). Any other id, and that of a page that is not live, is the ordinary not-found page.
export const Route = createFileRoute('/custom-pages/$id')({
  server: {
    handlers: {
      GET: async ({ request, params, next }) => (await framedCustomPage(request, params.id)) ?? next(),
    },
  },
  loader: () => {
    throw notFound();
  },
  component: () => null,
});

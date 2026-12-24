import { createFileRoute } from '@tanstack/react-router';
import { customPageFont } from '../../../server/custom-page.ts';

// /custom-pages/fonts/<name>: the fonts of a custom page's sealed document.
export const Route = createFileRoute('/custom-pages/fonts/$name')({
  server: { handlers: { GET: ({ params }) => customPageFont(params.name) } },
});

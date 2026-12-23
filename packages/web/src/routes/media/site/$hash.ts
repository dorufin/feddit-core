import { createFileRoute } from '@tanstack/react-router';
import { siteImageResponse } from './-serve.ts';

// /media/site/<hash>: one of the site's own pictures, at the address its content's hash gives it.
export const Route = createFileRoute('/media/site/$hash')({
  server: {
    handlers: {
      GET: ({ params, request }) => siteImageResponse(params.hash, request),
      HEAD: ({ params, request }) => siteImageResponse(params.hash, request),
    },
  },
});

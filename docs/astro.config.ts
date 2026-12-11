import { satteri } from '@astrojs/markdown-satteri';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';
import starlightLlmsTxt from 'starlight-llms-txt';
import starlightOpenAPI, { openAPISidebarGroups } from 'starlight-openapi';

// DOCS_BASE serves the site under a sub-path (default '/'), DOCS_SITE is its public origin.
// llms.txt needs absolute links, so without DOCS_SITE they point at the dev server.
const trimmed = (process.env.DOCS_BASE ?? '').replace(/^\/+|\/+$/g, '');
const base = trimmed ? `/${trimmed}/` : '/';
const site = process.env.DOCS_SITE || 'http://localhost:4321';

/** One sidebar group per folder under src/content/docs, so pages are added without editing this file. */
const section = (label: string, directory: string) => ({ label, items: [{ autogenerate: { directory } }] });

export default defineConfig({
  base,
  site,
  trailingSlash: 'always',
  markdown: {
    processor: satteri({
      mdastPlugins: [
        {
          // Pages link from the site root (`/self-hosting/mail/`); Astro does not add the base to
          // Markdown links, so this does, before the links validator reads them.
          name: 'links-from-base',
          link(node, ctx) {
            if (base !== '/' && node.url.startsWith('/') && !node.url.startsWith('//')) {
              ctx.setProperty(node, 'url', base + node.url.slice(1));
            }
          },
        },
      ],
    }),
  },
  integrations: [
    starlight({
      title: 'feddit-core docs',
      plugins: [
        starlightLinksValidator(),
        starlightLlmsTxt(),
        // A placeholder until the API's own OpenAPI document replaces the file.
        starlightOpenAPI([{ base: 'api/reference', schema: './openapi/feddit-core.yaml', sidebar: { label: 'Reference' } }]),
      ],
      sidebar: [
        section('Introduction', 'introduction'),
        section('Using feddit-core', 'using'),
        section('Moderating', 'moderating'),
        section('Administering', 'administering'),
        section('Self-hosting', 'self-hosting'),
        section('Federation', 'federation'),
        {
          label: 'API',
          items: [
            'api/getting-started',
            'api/tokens-and-scopes',
            'api/rate-limits',
            'api/errors',
            'api/pagination',
            ...openAPISidebarGroups,
            'api/changelog',
          ],
        },
        section('Contributing', 'contributing'),
      ],
    }),
  ],
});

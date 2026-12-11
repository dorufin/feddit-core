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
      hastPlugins: [
        {
          // Each table gets a rounded frame that scrolls when the table is wider than the page.
          name: 'table-frame',
          element: {
            filter: ['table'],
            visit(node, ctx) {
              ctx.wrapNode(node, { raw: '<div class="table-wrap"></div>' });
            },
          },
        },
      ],
    }),
  },
  integrations: [
    starlight({
      title: 'feddit-core docs',
      customCss: ['@fontsource-variable/inter', '@fontsource-variable/roboto-mono', './src/styles/theme.css'],
      components: {
        PageTitle: './src/components/PageTitle.astro',
        SiteTitle: './src/components/SiteTitle.astro',
      },
      // Lets the reference's long paths in the sidebar wrap at their slashes.
      routeMiddleware: './src/routeData.ts',
      expressiveCode: {
        themes: ['vitesse-dark', 'vitesse-light'],
        // Untitled shell blocks get no empty terminal title bar; a `title` shows as a tab.
        defaultProps: { frame: 'code' },
        styleOverrides: {
          borderRadius: '1rem',
          // The width also draws the rule under a block's title; the outer edge stays invisible.
          borderWidth: '1px',
          borderColor: 'transparent',
          codeBackground: 'var(--pb-raised)',
          codeFontFamily: 'var(--__sl-font-mono)',
          codeFontSize: '0.8125rem',
          codeLineHeight: '1.65',
          uiFontFamily: 'var(--__sl-font)',
          uiFontSize: '0.8125rem',
          uiFontWeight: '500',
          frames: {
            frameBoxShadowCssValue: 'none',
            editorBackground: 'var(--pb-raised)',
            editorTabBarBackground: 'var(--pb-raised)',
            editorTabBarBorderBottomColor: 'var(--sl-color-hairline)',
            editorActiveTabBackground: 'var(--pb-raised)',
            editorActiveTabForeground: 'var(--pb-muted)',
            editorActiveTabBorderColor: 'transparent',
            editorActiveTabIndicatorTopColor: 'transparent',
            editorActiveTabIndicatorBottomColor: 'var(--sl-color-hairline)',
            terminalBackground: 'var(--pb-raised)',
            terminalTitlebarBackground: 'var(--pb-raised)',
            terminalTitlebarForeground: 'var(--pb-muted)',
            terminalTitlebarBorderBottomColor: 'var(--sl-color-hairline)',
            terminalTitlebarDotsOpacity: '0',
            inlineButtonBackground: 'var(--sl-color-bg)',
            inlineButtonBackgroundIdleOpacity: '1',
            inlineButtonForeground: 'var(--sl-color-text)',
            inlineButtonBorder: 'transparent',
          },
        },
      },
      plugins: [
        // The reference pages are generated at build time, so the validator cannot see them.
        starlightLinksValidator({ exclude: [`${base}api/reference/`, `${base}api/reference/**`] }),
        starlightLlmsTxt(),
        // The API's OpenAPI document, written by its export script (README.md, API reference). One
        // sidebar group per tag (the path's first segment), operations listed by path with their
        // method; each page is titled with the operation's summary.
        starlightOpenAPI([
          {
            base: 'api/reference',
            schema: './openapi/feddit-core.json',
            sidebar: {
              label: 'Reference',
              operations: { labels: 'path', badges: true, sort: 'alphabetical' },
              tags: { sort: 'alphabetical' },
            },
          },
        ]),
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
            'api/conventions',
            'api/posting-and-your-account',
            'api/moderation-and-admin',
            ...openAPISidebarGroups,
            'api/changelog',
          ],
        },
        section('Contributing', 'contributing'),
      ],
    }),
  ],
});

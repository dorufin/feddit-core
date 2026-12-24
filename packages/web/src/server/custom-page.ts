import { customPageAt, customPageDocument } from '@feddit-core/core/custom-pages/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import { parsePrefs } from '@feddit-core/core/prefs/cookie';
import { readSetting } from '@feddit-core/core/settings/read';
import { interItalicLatin, interLatin, interLatinExt, robotoMonoLatin } from '@feddit-core/ui/brand/page-fonts.ts';
import { toScheme } from '@feddit-core/ui/theme/root';
import { customPageDocument as documentOf, sandbox, type FontName } from '../shell/custom-page/document.ts';

// A live custom page's document (shell/custom-page/document.ts), an admin's code: always answered with the sandbox
// policy, so it is sealed however it is opened, framed or not. It is built without a session and sets no cookie, and
// nobody keeps it: an unpublish or a new publish holds from the next request.

const sealed = (html: string, framing: 'self' | 'none') =>
  new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': `sandbox ${sandbox}; frame-ancestors '${framing}'`,
      // For browsers that predate frame-ancestors.
      'x-frame-options': framing === 'self' ? 'SAMEORIGIN' : 'DENY',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });

async function htmlOf(id: string, scheme: 'light' | 'dark' | null): Promise<string | null> {
  const page = await customPageDocument(id);
  if (!page) return null;
  const [name, brand, { host }] = await Promise.all([readSetting('site.name'), readSetting('site.brand'), localHandles()]);
  return documentOf({ ...page, siteName: name || host, brand, scheme });
}

/**
 * GET /custom-pages/<id>: the document for the site's own frame around it, null when no live page has the id. No cookie
 * is read: the frame's address names the scheme.
 */
export async function framedCustomPage(request: Request, id: string): Promise<Response | null> {
  const asked = new URL(request.url).searchParams.get('scheme');
  const html = await htmlOf(id, asked === 'light' || asked === 'dark' ? asked : null);
  return html === null ? null : sealed(html, 'self');
}

/**
 * GET /<address> of a page shown alone in the window: the same document, which nothing may frame; null for any other
 * address. Of the request's cookies only the display one is read, for the colour scheme the viewer chose.
 */
export async function fullCustomPage(request: Request, address: string): Promise<Response | null> {
  const page = await customPageAt(address);
  if (page?.shown !== 'full') return null;
  const scheme = toScheme(parsePrefs(request.headers.get('cookie')).scheme);
  const html = await htmlOf(page.id, scheme === 'system' ? null : scheme);
  return html === null ? null : sealed(html, 'none');
}

const files: Record<FontName, string> = {
  'inter-latin': interLatin,
  'inter-latin-ext': interLatinExt,
  'inter-italic-latin': interItalicLatin,
  'roboto-mono-latin': robotoMonoLatin,
};

/** GET /custom-pages/fonts/<name>: a font for the sealed document, whose own origin may only use one every origin may read. */
export function customPageFont(name: string): Response {
  const file = Object.entries(files).find(([known]) => known === name)?.[1];
  if (!file) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(Buffer.from(file.slice(file.indexOf(',') + 1), 'base64'), {
    headers: {
      'content-type': 'font/woff2',
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=604800',
      'x-content-type-options': 'nosniff',
    },
  });
}

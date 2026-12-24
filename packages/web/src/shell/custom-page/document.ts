import type { SiteBrand } from '@feddit-core/schema/site-settings';
import { colours } from './colours.ts';

// A custom page's document, the same for its visitors (server/custom-page.ts) and in the editor's preview: the site's
// fonts, colours and plain elements in a cascade layer, which any CSS of the page beats, a small script, and the page's
// code as written. It always runs sealed, with an origin of its own (`sandbox`): it reaches no cookie, storage or
// signed-in answer of the site, and the script's messages (told.ts) are all that crosses.

/** What a custom page may do: run scripts, send forms, open windows. Never allow-same-origin, which would unseal it. */
export const sandbox = 'allow-scripts allow-forms allow-popups';

/** Where the document of a live page is answered (routes/custom-pages/$id.tsx). `scheme` is the viewer's choice; none follows the system. */
export const documentPath = (id: string, scheme: 'light' | 'dark' | null) => `/custom-pages/${id}${scheme ? `?scheme=${scheme}` : ''}`;

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXTENDED =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
/** Mux UI's faces for Latin, cut as its own sheet cuts them (server/custom-page.ts has the files); other scripts take the system's. */
const fonts = [
  { name: 'inter-latin', family: 'Inter', style: 'normal', range: LATIN },
  { name: 'inter-latin-ext', family: 'Inter', style: 'normal', range: LATIN_EXTENDED },
  { name: 'inter-italic-latin', family: 'Inter', style: 'italic', range: LATIN },
  { name: 'roboto-mono-latin', family: 'Roboto Mono', style: 'normal', range: LATIN },
] as const;
export type FontName = (typeof fonts)[number]['name'];
const faces = fonts
  .map(
    ({ name, family, style, range }) =>
      `@font-face{font-family:'${family}';font-style:${style};font-weight:100 900;font-display:swap;src:url(/custom-pages/fonts/${name}) format('woff2');unicode-range:${range}}`,
  )
  .join('');

/** What plain HTML looks like. */
const elements = `
*{box-sizing:border-box}
html{background:var(--feddit-background);color:var(--feddit-text);font:400 16px/1.5 var(--feddit-font);-webkit-text-size-adjust:100%}
body{display:flow-root;margin:0;padding:20px;overflow-wrap:break-word}
body>:nth-child(1 of :not(style,script,link,meta,title)){margin-top:0}body>:nth-last-child(1 of :not(style,script,link,meta,title)){margin-bottom:0}
h1,h2,h3,h4{margin:1.5em 0 .5em;color:var(--feddit-strong);font-weight:600;line-height:1.25}
h1{font-size:28px}h2{font-size:20px}h3,h4{font-size:16px}
p,ul,ol,table,blockquote,pre,form,details,figure{margin:0 0 1em}
p,ul,ol,blockquote,details{max-width:75ch}
ul,ol{padding-left:1.5em}li{margin:.25em 0}
a{color:var(--feddit-brand)}
img,video,iframe,svg{max-width:100%}img,video{height:auto;border-radius:var(--feddit-radius)}
table{border-collapse:collapse}th,td{padding:8px 24px 8px 0;border-bottom:1px solid var(--feddit-line);text-align:left}th{font-weight:500}
blockquote{padding:8px 16px;border-left:4px solid var(--feddit-brand);background:var(--feddit-surface)}
code,pre{font:14px/1.5 var(--feddit-mono)}pre{overflow:auto;padding:16px;border-radius:var(--feddit-radius);background:var(--feddit-surface)}
hr{margin:2em 0;border:0;border-top:1px solid var(--feddit-line)}
label{font-weight:500}
input,select,textarea,button{min-height:36px;padding:6px 12px;border:1px solid var(--feddit-field);border-radius:var(--feddit-radius);background:var(--feddit-background);color:inherit;font:400 16px/1.4 var(--feddit-font)}
input:not([type=checkbox],[type=radio],[type=range]),select,textarea{display:block;width:100%;max-width:28rem;margin-top:4px}
input[type=checkbox],input[type=radio]{width:20px;min-height:0;height:20px;margin:0 8px 0 0;padding:0;vertical-align:-4px;accent-color:var(--feddit-button)}
input[type=range]{min-height:0;padding:0}
button{border:0;background:var(--feddit-button);color:var(--feddit-on-button);font-weight:500;cursor:pointer}button:hover{background:var(--feddit-button-hover)}
summary{min-height:24px;font-weight:500;cursor:pointer}
:focus-visible{outline:2px solid var(--feddit-focus);outline-offset:2px}`.replaceAll('\n', '');

/** The site's look as a sheet: the viewer's scheme where one is chosen (html's data-scheme), else the system's. */
function look(brand: SiteBrand): string {
  const scheme = (name: 'light' | 'dark') =>
    `color-scheme:${name};${Object.entries(colours[brand][name])
      .map(([colour, value]) => `--feddit-${colour}:${value}`)
      .join(';')}`;
  return (
    `${faces}@layer feddit{:root{--feddit-font:Inter,system-ui,sans-serif;--feddit-mono:'Roboto Mono',ui-monospace,monospace;--feddit-radius:1rem;${scheme('light')}}` +
    `@media (prefers-color-scheme:dark){:root:not([data-scheme=light]){${scheme('dark')}}}:root[data-scheme=dark]{${scheme('dark')}}${elements}}`
  );
}

/**
 * Runs before the page's code. In the site's frame it tells the page's height and a script's error, and takes the
 * viewer's scheme when it changes. Alone in the window it tells nothing; it only keeps a link that asks for a new tab in
 * this one, since a tab opened from here would be sealed too, and most sites break so. On the window, so a page's own
 * handlers come first.
 *
 * A link that was pressed goes another way, which the page's code cannot use: a port of this script's own, whose other
 * end is the first thing the document sends (sealed-page.tsx takes no later one). The code may ask and dispatch what it
 * likes; only a real event (`isTrusted`) is told there, once. Strict, so nothing it calls can find its way back in.
 */
const script = `(() => { 'use strict';
const framed = parent !== window, root = document.documentElement;
const { port1, port2 } = new MessageChannel(), say = port1.postMessage.bind(port1);
if (framed) parent.postMessage(null, '*', [port2]);
const tell = (told) => framed && parent.postMessage({ feddit: told }, '*');
const tellHeight = () => tell({ height: Math.ceil(root.getBoundingClientRect().height) });
const failed = (message, line) => tell({ error: String(message).replace(/^Uncaught (\\w*Error: )?/, ''), line });
addEventListener('error', (event) => event.message && failed(event.message, event.filename === location.href ? event.lineno : 0));
addEventListener('unhandledrejection', (event) => failed(event.reason?.message ?? event.reason, 0));
const press = (event) => {
  const link = event.target instanceof Element && event.target.closest('a[href],area[href]');
  if (!link || event.defaultPrevented || event.button > 1 || link.hasAttribute('download')) return;
  if (link.protocol !== 'https:' && link.protocol !== 'http:') return;
  const elsewhere = link.target !== '' && link.target !== '_self';
  if (!framed) {
    if (elsewhere && event.button === 0) { event.preventDefault(); location.assign(link.href); }
    return;
  }
  event.preventDefault();
  if (!event.isTrusted) return;
  if (link.hash && link.href.split('#')[0] === document.baseURI.split('#')[0]) {
    const place = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (!place) return;
    place.scrollIntoView();
    return say({ open: link.href, at: Math.round(place.getBoundingClientRect().top + scrollY) });
  }
  say({ open: link.href, newTab: elsewhere || event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey });
};
addEventListener('click', press);
addEventListener('auxclick', press);
for (const type of ['pointerdown', 'click']) addEventListener(type, (event) => event.isTrusted && say({ pressed: true }), true);
addEventListener('message', (event) => {
  if (!framed || event.source !== parent || !event.data?.feddit) return;
  const { scheme } = event.data.feddit;
  if (scheme === 'light' || scheme === 'dark') root.dataset.scheme = scheme;
  else if (scheme === null) delete root.dataset.scheme;
  tellHeight();
});
new ResizeObserver(tellHeight).observe(root);
})()`.replaceAll('\n', ' ');

const escaped = (text: string) => text.replace(/\s+/g, ' ').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

/** The first line of the document's that is the page's code: everything before it is on one. */
export const CODE_STARTS = 2;

export function customPageDocument({
  title,
  address,
  code,
  siteName,
  brand,
  scheme,
}: {
  title: string;
  address: string;
  code: string;
  siteName: string;
  brand: SiteBrand;
  /** The viewer's choice, null for the system's. */
  scheme: 'light' | 'dark' | null;
}): string {
  // Relative links and #places are the page's own address's, wherever the document itself is answered.
  const here = `/${escaped(address)}`;
  const name = escaped(siteName ? `${title} · ${siteName}` : title);
  return (
    `<!doctype html><html lang="en"${scheme ? ` data-scheme="${scheme}"` : ''}><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}</title><meta property="og:title" content="${escaped(title)}">` +
    `<base href="${here}"><link rel="canonical" href="${here}"><style>${look(brand)}</style><script>${script}</script></head><body>\n${code}\n</body></html>\n`
  );
}

// Mux UI's own font files as data URLs, for the server to hand to pages that cannot use Mux UI's sheet: a custom page
// is sealed, with an origin of its own (packages/web/src/server/custom-page.ts). Server only: never in a page's script.
export { default as interLatin } from '../../node_modules/@muxui/react/assets/fonts/Inter-latin.woff2?inline';
export { default as interLatinExt } from '../../node_modules/@muxui/react/assets/fonts/Inter-latin-ext.woff2?inline';
export { default as interItalicLatin } from '../../node_modules/@muxui/react/assets/fonts/Inter-Italic-latin.woff2?inline';
export { default as robotoMonoLatin } from '../../node_modules/@muxui/react/assets/fonts/RobotoMono-latin.woff2?inline';

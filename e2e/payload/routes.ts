// The pages the payload budget covers (budget.spec.ts), each measured on a first visit with a
// cold cache. A lane that adds a page asks root to add it here, or to list it under notPages
// with the reason it has no markup to budget: the inventory test in budget.spec.ts fails
// until one of the two is done, so a new page cannot slip past the budget unmeasured.
// Each page carries its own script budget (`js`): what it measured when the budget was set plus
// 5%, rounded up to 0.1 kB, stored as the number itself. The README says how to re-measure and
// when to raise one.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { ScriptBudget } from './budget.ts';
import { fixtures } from './fixtures.ts';

export interface PayloadRoute {
  /** The page's file route, as `FileRoutesByFullPath` in routeTree.gen.ts spells it. */
  route: string;
  /** The page as the test names it. */
  path: string;
  /**
   * The URL to visit when the page needs data from the lane database (a post, an invite code, a
   * mailed token): it is skipped against a remote BASE_URL, where there is no database to seed.
   */
  target?: (baseURL: string) => string | Promise<string>;
  /** The page is for a signed-in admin (two-factor on); the visit carries their session. Skipped against a remote BASE_URL, too. */
  admin?: true;
  /** The composer: the one route that may load the editor's lazy chunk (vendor-editor). */
  composer?: true;
  /** Renders regular, italic and code text, so it is where the font budget is measured. */
  fonts?: true;
  /** The page's React and Mux UI JavaScript budget, enforced: a first visit over it fails. */
  js: ScriptBudget;
  /** The composer only: the budget of `/submit` signed in, which e2e/composer/payload.spec.ts measures. */
  signedInJs?: ScriptBudget;
  /**
   * Text the page must show before it is measured, from data seeded on the lane database. A remote
   * BASE_URL still measures the page, without this check.
   */
  shows?: (baseURL: string) => Promise<RegExp>;
}

/** A post page needs a post: the first one lane B1's seed (testing/seed-b1.ts) puts in the database. */
const seededPost = () => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-b1.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  return `/post/${(JSON.parse(out) as { posts: { plain: string } }).posts.plain}`;
};

/** The permalink page needs a comment: lane D's seed (testing/seed-d.ts) puts a thread in the database. */
const seededPermalink = () => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-d.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  const { posts, comments } = JSON.parse(out) as { posts: { thread: string }; comments: { first: string } };
  return `/post/${posts.thread}/comments/${comments.first}`;
};

/** The community page and its edit form need a community: lane COMM's seed (testing/seed-comm.ts) makes one with a description, languages and posts. */
const seededCommunity = (suffix = '') => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-comm.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  return `/c/${(JSON.parse(out) as { communities: { open: { handle: string } } }).communities.open.handle}${suffix}`;
};

/** The report form and its receipt need a report the payload admin filed: lane REP's seed (testing/seed-rep.ts) makes one. */
const seededReport = async (base: string) => {
  const { admin } = await fixtures(base);
  const out = execFileSync('node', ['packages/core/src/testing/seed-rep.ts', 'payload', admin.name], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  return JSON.parse(out) as { postId: string; number: number };
};
let reported: ReturnType<typeof seededReport> | undefined;
const reportedOnce = (base: string) => (reported ??= seededReport(base));

const bidiControls = '\\u202A-\\u202E\\u2066-\\u2069\\u200E\\u200F\\u061C';
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The name part of a community handle as `Handle` draws it: `!` and the name, each directional
 * control replaced by one visible character (the replacement mark), never left as the control.
 * Whichever mark the app picks, the font check then measures the glyph it is drawn with.
 */
function drawnName(handle: string): RegExp {
  const name = handle.slice(0, handle.lastIndexOf('@'));
  const parts = name.split(new RegExp(`[${bidiControls}]`));
  if (parts.length < 2) throw new Error(`${JSON.stringify(handle)} has no directional control in its name`);
  return new RegExp(`^!${parts.map(escaped).join(`[^\\s${bidiControls}]`)}$`);
}

export const routes: readonly PayloadRoute[] = [
  { route: '/', path: '/', js: { budget: 256.4, measured: 244.1, on: '2026-12-20' } },
  { route: '/local/', path: '/local', js: { budget: 256.4, measured: 244.1, on: '2026-12-20' } },
  { route: '/subscribed/', path: '/subscribed', js: { budget: 251.3, measured: 239.3, on: '2026-12-20' } },
  { route: '/moderating/', path: '/moderating', js: { budget: 251.3, measured: 239.3, on: '2026-12-20' } },
  // Seeded first, so the font budget always measures the replacement mark at the head of the list.
  {
    route: '/communities/',
    path: '/communities',
    js: { budget: 283.2, measured: 269.7, on: '2026-12-20' },
    shows: async (base) => drawnName((await fixtures(base)).bidiCommunity),
  },
  { route: '/resolve/', path: '/resolve', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  { route: '/auth/sign-in', path: '/auth/sign-in', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  { route: '/auth/sign-up', path: '/auth/sign-up', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  {
    route: '/auth/sign-up',
    path: '/auth/sign-up?invite=<code>',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: async (base) => `/auth/sign-up?invite=${(await fixtures(base)).inviteCode}`,
  },
  { route: '/auth/reset', path: '/auth/reset', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  {
    route: '/auth/reset',
    path: '/auth/reset?token=<mailed>',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: async (base) => (await fixtures(base)).resetPath,
  },
  { route: '/auth/two-factor', path: '/auth/two-factor', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  // Email and Google sign-in. Without the state each step needs (a challenge, a pending sign-up), check and finish send
  // the visitor back to the start; signed-in, with no notice to show, goes on to the feed, so it carries the home
  // feed's budget and moves with it.
  { route: '/auth/password', path: '/auth/password', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  { route: '/auth/check', path: '/auth/check', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  {
    route: '/auth/email',
    path: '/auth/email?token=<any>',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: () => '/auth/email?token=x',
  },
  { route: '/auth/finish', path: '/auth/finish', js: { budget: 229.5, measured: 218.5, on: '2026-12-14' } },
  { route: '/auth/signed-in', path: '/auth/signed-in', js: { budget: 256.4, measured: 244.1, on: '2026-12-20' } },
  {
    route: '/auth/google/',
    path: '/auth/google?error=google.failed',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: () => '/auth/google?error=google.failed',
  },
  {
    route: '/auth/verify',
    path: '/auth/verify?token=<mailed>',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: async (base) => (await fixtures(base)).verifyPath,
  },
  {
    route: '/auth/verify',
    path: '/auth/verify (signed in)',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: () => '/auth/verify',
    admin: true,
  },
  {
    route: '/invite/$code',
    path: '/invite/<code>',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: async (base) => `/invite/${(await fixtures(base)).inviteCode}`,
  },
  // The settings and admin tab lists a phone opens on. The check's window is a computer's, where each moves on to its
  // area's first tab once hydrated (useFirstTabOnWide), so each carries that tab's figure: /settings/account's, /admin/settings's.
  { route: '/settings/', path: '/settings', js: { budget: 244.1, measured: 232.4, on: '2026-12-20' }, admin: true },
  { route: '/admin/', path: '/admin', js: { budget: 319.4, measured: 304.1, on: '2026-12-20' }, admin: true },
  { route: '/settings/account/', path: '/settings/account', js: { budget: 244.1, measured: 232.4, on: '2026-12-20' }, admin: true },
  { route: '/settings/security/', path: '/settings/security', js: { budget: 244.9, measured: 233.2, on: '2026-12-20' }, admin: true },
  { route: '/settings/api-tokens/', path: '/settings/api-tokens', js: { budget: 246.4, measured: 234.6, on: '2026-12-20' }, admin: true },
  {
    route: '/settings/api-tokens/new',
    path: '/settings/api-tokens/new',
    js: { budget: 311.7, measured: 296.8, on: '2026-12-20' },
    admin: true,
  },
  { route: '/settings/blocks/', path: '/settings/blocks', js: { budget: 262.7, measured: 250.1, on: '2026-12-20' }, admin: true },
  {
    route: '/u/$handle/',
    path: '/u/<handle>',
    js: { budget: 249.0, measured: 237.1, on: '2026-12-20' },
    target: async (base) => `/u/${(await fixtures(base)).admin.name}`,
  },
  {
    route: '/u/$handle/edit',
    path: '/u/<handle>/edit',
    js: { budget: 249.6, measured: 237.7, on: '2026-12-20' },
    target: async (base) => `/u/${(await fixtures(base)).admin.name}/edit`,
    admin: true,
  },
  // The phone's You tab (Commons).
  { route: '/you/', path: '/you', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' }, admin: true },
  { route: '/notifications/', path: '/notifications', js: { budget: 244.6, measured: 232.9, on: '2026-12-20' }, admin: true },
  { route: '/saved/', path: '/saved', js: { budget: 239.3, measured: 227.9, on: '2026-12-14' }, admin: true },
  { route: '/admin/registration/', path: '/admin/registration', js: { budget: 244.6, measured: 232.9, on: '2026-12-20' }, admin: true },
  {
    route: '/admin/registration/create-account/',
    path: '/admin/registration/create-account',
    js: { budget: 246.8, measured: 235.0, on: '2026-12-23' },
    admin: true,
  },
  // Under Registration and invites: the answers people gave when they signed up, and a sign-up question's page (`new` adds one).
  {
    route: '/admin/registration/answers/',
    path: '/admin/registration/answers',
    js: { budget: 244.6, measured: 232.9, on: '2026-12-20' },
    admin: true,
  },
  {
    route: '/admin/registration/questions/$id',
    path: '/admin/registration/questions/new',
    js: { budget: 311.0, measured: 296.1, on: '2026-12-20' },
    target: () => '/admin/registration/questions/new',
    admin: true,
  },
  { route: '/admin/sign-in/', path: '/admin/sign-in', js: { budget: 244.6, measured: 232.9, on: '2026-12-20' }, admin: true },
  // The Offer Google sign-in switch brings Mux UI's form fields chunk, as on /admin/settings.
  { route: '/admin/sign-in/google/', path: '/admin/sign-in/google', js: { budget: 277.9, measured: 264.6, on: '2026-12-20' }, admin: true },
  {
    route: '/admin/sign-in/bot-check/',
    path: '/admin/sign-in/bot-check',
    js: { budget: 311.0, measured: 296.1, on: '2026-12-20' },
    admin: true,
  },
  { route: '/c/$handle/', path: '/c/<handle>', js: { budget: 252.8, measured: 240.7, on: '2026-12-20' }, target: () => seededCommunity() },
  { route: '/c/new', path: '/c/new', js: { budget: 230.8, measured: 219.8, on: '2026-12-14' }, admin: true },
  {
    route: '/c/$handle/edit',
    path: '/c/<handle>/edit',
    js: { budget: 253.4, measured: 241.3, on: '2026-12-20' },
    target: () => seededCommunity('/edit'),
    admin: true,
  },
  {
    route: '/c/$handle/mods',
    path: '/c/<handle>/mods',
    js: { budget: 252.8, measured: 240.7, on: '2026-12-20' },
    target: () => seededCommunity('/mods'),
    admin: true,
  },
  { route: '/admin/bans/', path: '/admin/bans', js: { budget: 247.8, measured: 236.0, on: '2026-12-20' }, admin: true },
  { route: '/admin/peers/', path: '/admin/peers', js: { budget: 247.8, measured: 236.0, on: '2026-12-20' }, admin: true },
  { route: '/modlog/', path: '/modlog', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  { route: '/admin/reports/', path: '/admin/reports', js: { budget: 244.6, measured: 232.9, on: '2026-12-20' }, admin: true },
  { route: '/admin/settings/', path: '/admin/settings', js: { budget: 319.4, measured: 304.1, on: '2026-12-20' }, admin: true },
  { route: '/admin/custom-code/', path: '/admin/custom-code', js: { budget: 318.4, measured: 303.2, on: '2026-12-20' }, admin: true },
  { route: '/admin/admins/', path: '/admin/admins', js: { budget: 244.6, measured: 232.9, on: '2026-12-20' }, admin: true },
  { route: '/admin/pages/', path: '/admin/pages', js: { budget: 263.3, measured: 250.7, on: '2026-12-20' }, admin: true },
  // Not measured yet: the radios, the dialogs and the rows' menu bring what /admin/settings loads, so it starts at that page's figure.
  { route: '/admin/communities/', path: '/admin/communities', js: { budget: 319.4, measured: 304.1, on: '2026-12-20' }, admin: true },
  { route: '/admin/sidebar/', path: '/admin/sidebar', js: { budget: 323.7, measured: 308.2, on: '2026-12-21' }, admin: true },
  {
    route: '/admin/pages/$slug/$language',
    path: '/admin/pages/<slug>/<language>',
    js: { budget: 238.2, measured: 226.8, on: '2026-12-14' },
    target: () => '/admin/pages/rules/en',
    admin: true,
  },
  // Not measured yet: its dialogs, tabs, menu and switches are the sidebar editor's, so it starts at that page's figure.
  {
    route: '/admin/pages/custom/$id',
    path: '/admin/pages/custom/<id>',
    js: { budget: 323.7, measured: 308.2, on: '2026-12-21' },
    target: () => '/admin/pages/custom/new',
    admin: true,
  },
  { route: '/$slug', path: '/about', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' }, target: () => '/about' },
  { route: '/instances/', path: '/instances', js: { budget: 228.6, measured: 217.7, on: '2026-12-14' } },
  { route: '/admin/media/', path: '/admin/media', js: { budget: 238.5, measured: 227.1, on: '2026-12-14' }, admin: true },
  { route: '/post/$id/', path: '/post/<id>', js: { budget: 259.3, measured: 246.9, on: '2026-12-22' }, target: seededPost },
  {
    route: '/post/$id/comments/$commentId',
    path: '/post/<id>/comments/<commentId>',
    js: { budget: 258.1, measured: 245.8, on: '2026-12-22' },
    target: seededPermalink,
  },
  // Signed out, /submit is a redirect to sign-in, so this entry measures the sign-in page it lands on
  // and cannot show the composer's weight. The signed-in figure is measured through the composer's own fixture
  // (e2e/composer/payload.spec.ts), against signedInJs.
  {
    route: '/submit/',
    path: '/submit',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    signedInJs: { budget: 285.8, measured: 272.1, on: '2026-12-14' },
    composer: true,
  },
  {
    route: '/report/',
    path: '/report?kind=post&id=<id>',
    js: { budget: 264.4, measured: 251.8, on: '2026-12-14' },
    target: async (base) => `/report?kind=post&id=${(await reportedOnce(base)).postId}`,
    admin: true,
  },
  {
    route: '/report/sent/',
    path: '/report/sent?n=<number>',
    js: { budget: 228.6, measured: 217.7, on: '2026-12-14' },
    target: async (base) => `/report/sent?n=${(await reportedOnce(base)).number}`,
    admin: true,
  },
  // The gallery (behind FEDDIT_CORE_UI_KIT=1, a 404 in production) loads every component at once,
  // so it is no visitor's first visit.
  { route: '/kit/', path: '/kit', js: { budget: 280.5, measured: 267.1, on: '2026-12-14' }, fonts: true },
];

/** File routes that send no page, so there is no payload to budget; each says why. */
export const notPages: Readonly<Record<string, string>> = {
  '/admin': "a layout group; /admin itself is its index route's page, the admin tabs (/admin/)",
  '/auth': 'a layout group; /auth itself answers 404',
  '/invite': 'a layout group; /invite itself answers 404',
  '/settings': "a layout group; /settings itself is its index route's page, the settings tabs (/settings/)",
  // Layouts over a page with tabs: each draws its index route's page and keeps it on screen while another tab, sort or
  // page loads (shell/kept-page.ts), so their payload is that page's, budgeted there.
  '/communities': 'a layout; it draws /communities (/communities/), budgeted there',
  '/notifications': 'a layout; it draws /notifications (/notifications/), budgeted there',
  '/settings/blocks': 'a layout; it draws /settings/blocks (/settings/blocks/), budgeted there',
  '/c/$handle': 'a layout; it draws the community page (/c/$handle/), budgeted there, and holds its edit and moderators pages',
  '/u/$handle': 'a layout; it draws the profile (/u/$handle/), budgeted there, and holds its edit page',
  '/kit/$composition': "the gallery's state pages, which e2e/support/states.ts drives; /kit carries the gallery's budget",
  '/healthz': 'a probe answering plain text',
  '/readyz': 'a probe answering plain text',
  '/auth/sign-out': 'a form post that answers with a redirect',
  '/auth/google/return': "Google's return, which answers with a redirect",
  '/communities/follow': 'the POST endpoint of Join and Leave; a GET answers 404',
  '/communities/pins': 'the POST endpoint of the stars and their moves; a GET answers 404',
  '/post/$id/comments/': 'the POST endpoint of the comment forms; a GET redirects to the post page',
  '/post/$id/visit': 'the POST endpoint that records a thread visit; a GET redirects to the post page',
  '/admin/settings/images/$slot': "the POST endpoint of the site's logo and favicon; it answers with a redirect or JSON",
  '/media/proxy/$signature/$target': 'an image endpoint, not a page',
  '/modlog/act': 'the POST endpoint of the moderator forms; it answers with a redirect or JSON',
  '/media/$id': 'an uploaded image endpoint, not a page',
  '/custom-pages/$id': "a custom page's sealed document, an admin's own code with none of the app's script",
  '/custom-pages/fonts/$name': "a custom page's fonts, not a page",
  '/media/site/$hash': "the site's own logo and favicon, an image endpoint, not a page",
  '/api/$': 'the JSON API under /api/v1; every answer is JSON, never a page',
  '/all/': "All's old address, now a permanent redirect to Home (`/`)",
  '/popular/': "Popular's old address, now a permanent redirect to Home (`/`)",
  '/feed.atom': "Home's Atom feed, an XML document for feed readers, not a page",
  '/local/feed.atom': "Local's Atom feed, an XML document for feed readers, not a page",
  '/c/$handle/feed.atom': "a community's Atom feed, an XML document for feed readers, not a page",
  '/u/$handle/feed.atom': "a person's Atom feed, an XML document for feed readers, not a page",
};

/** File routes that are neither budgeted nor listed as having no payload. */
export const unaccounted = (inventory: readonly string[]) =>
  inventory.filter((route) => !routes.some((budgeted) => budgeted.route === route) && !(route in notPages));

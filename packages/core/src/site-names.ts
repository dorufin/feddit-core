import { type } from 'arktype';

// The names this instance keeps its state under outside the process: the label of every key derived
// from the auth secret and of the auth records it stores (AUTH_KEY_LABEL), and the prefix of every cookie
// and browser storage key (COOKIE_PREFIX). Both default to `feddit-core`. A deployment whose sessions,
// stored secrets and browser state were made under other names sets them to those names, so they stay
// valid. deploy/README.md documents both.

export const DEFAULT_SITE_NAME = 'feddit-core';

/** Lowercase letters and digits, in words joined by single hyphens; empty means the default. */
const Name = type(/^([a-z0-9]+(-[a-z0-9]+)*)?$/).and('string <= 64');

const variables = ['AUTH_KEY_LABEL', 'COOKIE_PREFIX'] as const;

export type SiteNames = { authKeyLabel: string; cookiePrefix: string };

/**
 * The two settings of `env` (the process environment unless a test passes its own). Throws a message
 * that names the variable, never its value. The web server checks them at startup (site-names-plugin.ts).
 */
export function siteNames(env: NodeJS.ProcessEnv = process.env): SiteNames {
  const wrong = variables.filter((name) => env[name] !== undefined && !Name.allows(env[name]));
  if (wrong.length > 0)
    throw new Error(`invalid ${wrong.join(' and ')}: lowercase letters and digits, in words joined by single hyphens, 64 at most`);
  return { authKeyLabel: env.AUTH_KEY_LABEL || DEFAULT_SITE_NAME, cookiePrefix: env.COOKIE_PREFIX || DEFAULT_SITE_NAME };
}

/** The label the auth secret's derived keys and the auth records are made under (identity/auth.ts). */
export const authKeyLabel = () => siteNames().authKeyLabel;

/**
 * Every cookie and browser storage key under `prefix`: better-auth's cookies, the signed ones of our own
 * and the age gate as `<prefix>.<name>`, the display cookies as `<prefix with _ for ->_<name>`, and the
 * page's local and session storage keys. Pure, so the page reads and writes the names the server does.
 */
export function browserNames(prefix: string) {
  const under = prefix.replaceAll('-', '_');
  return {
    /** better-auth's cookiePrefix. */
    authPrefix: prefix,
    /** better-auth's session cookie, without the __Secure- an https origin adds. */
    session: `${prefix}.session_token`,
    /** A signed cookie of our own (identity/cookies.ts), without the __Secure- an https origin adds. */
    own: (name: string) => `${prefix}.${name}`,
    ageGate: `${prefix}.age_gate`,
    prefs: `${under}_prefs`,
    nsfwAlways: `${under}_nsfw`,
    nsfwOnce: `${under}_nsfw_once`,
    side: `${under}_side`,
    banner: `${under}_banner`,
    directoryView: `${under}_dir_view`,
    addSeen: `${under}_add_seen`,
    /** localStorage: the sidebar's folded sections. */
    sideSections: `${under}_side_closed`,
    /** localStorage: a draft's key starts with this. */
    draft: `${prefix}.draft:`,
    /** localStorage: the start of a draft key from before drafts were scoped to a person. */
    unscopedDraft: `${prefix}.draft.`,
    /** sessionStorage: where the reader left each feed. */
    feedPlaces: `${prefix}.feed-places`,
  };
}

export type BrowserNames = ReturnType<typeof browserNames>;

/** The cookie and storage names of this process's COOKIE_PREFIX. Server code only: the page gets the prefix from the root loader. */
export const cookieNames = (): BrowserNames => browserNames(siteNames().cookiePrefix);

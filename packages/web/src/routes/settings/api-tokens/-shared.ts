import { adminScopes, modScopes, type ApiScope } from '@feddit-core/schema/api/scopes';

// What the API tokens pages share with their server code, and nothing of core's, so the client can load it:
// the addresses, the scope groups and presets for people, and the refusals the pages have messages for. Core's
// createToken enforces every rule; the form only mirrors them.

export const tokensPath = '/settings/api-tokens';
export const newTokenPath = '/settings/api-tokens/new';

export const presets = {
  read: ['read'],
  mod: ['read', 'mod:read', 'mod:write'],
  admin: ['read', 'admin:read', 'admin:reports', 'admin:bans'],
} as const satisfies Record<string, readonly ApiScope[]>;
export type Preset = keyof typeof presets;
export const presetIds = Object.keys(presets) as Preset[];

/** The scope groups in the order the form lists them; `who` limits a group to moderators or admins. */
export const scopeGroups = [
  { id: 'reading', scopes: ['read'] },
  { id: 'account', scopes: ['account:read', 'account:write'] },
  { id: 'posting', scopes: ['posts:write', 'comments:write', 'votes:write', 'reports:write', 'media:write', 'communities:write'] },
  { id: 'mod', who: 'mod', scopes: modScopes },
  { id: 'admin', who: 'admin', scopes: adminScopes },
] as const satisfies readonly { id: string; who?: 'mod' | 'admin'; scopes: readonly ApiScope[] }[];

export const isModScope = (scope: ApiScope) => (modScopes as readonly string[]).includes(scope);

/** Token lifetimes the form offers, in days; the longest only without moderation or admin scopes. */
export const expiryDays = ['30', '60', '90', '365'] as const;

/** The refusals tokens.json has messages for (`error.<code>`); any other shows as 'generic'. */
export const tokenErrors = [
  'token.name_invalid',
  'token.scopes_invalid',
  'token.expiry_invalid',
  'token.scope_ineligible',
  'token.limit',
  'token.not_found',
  'api.disabled',
  'auth.email_unverified',
  'auth.site_banned',
  'form.invalid',
  'rate.limited',
  'generic',
  'network',
] as const;
export type TokenError = (typeof tokenErrors)[number];
export const asTokenError = (code: string | undefined): TokenError | undefined =>
  code === undefined ? undefined : (tokenErrors.find((known) => known === code) ?? 'generic');

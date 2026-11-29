import type { CommunityListItem } from '@feddit-core/core/communities/read';

// The signed-out welcome on the home page (welcome.tsx): what it shows, worked out from the registration
// settings, the local communities and this browser's hide cookie. Plain functions, so they are tested alone.

/** The welcome's Hide form posts here (routes/welcome/hide.ts). */
export const hidePath = '/welcome/hide';

/** Set by the Hide form's POST; while it is there the server leaves the welcome out. */
export const welcomeCookieName = 'feddit_core_welcome';

/** One year, as the site banner's dismissal (shell/banner.tsx). */
const oneYear = 365 * 24 * 60 * 60;

/** Whether this browser hid the welcome, from a Cookie header. */
export function welcomeHidden(cookieHeader: string | null | undefined): boolean {
  return (cookieHeader ?? '').split(/;\s*/).includes(`${welcomeCookieName}=1`);
}

/** The hide cookie: the banner dismissal's attributes (Path=/, one year, SameSite=Lax, Secure on https). */
export function hideWelcomeCookie(secure: boolean): string {
  return `${welcomeCookieName}=1; Path=/; Max-Age=${oneYear}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/**
 * `open` (sign-up with an invite, the only way in) or `paused`. A full cap counts as paused: the
 * registration policy refuses every sign-up once the accounts reach it (registration.capped).
 */
export type SignUpState = 'open' | 'paused';

export function signUpState({ enabled, cap, accounts }: { enabled: boolean; cap: number; accounts: number }): SignUpState {
  return enabled && accounts < cap ? 'open' : 'paused';
}

/**
 * The community the paused line names as an example address, `!name@host`: the local community most people
 * follow among those anyone may post in, the first by name on a tie; null when there is none. `communities`
 * is the signed-out listing (listLocalCommunities: by name, the age-gated ones left out).
 */
export function exampleAddress(communities: readonly CommunityListItem[], host: string): string | null {
  const best = communities
    .filter((community) => !community.postingRestrictedToMods)
    .reduce<CommunityListItem | null>((pick, community) => (!pick || community.subscribers > pick.subscribers ? community : pick), null);
  return best ? `${best.actor.name}@${host}` : null;
}

/** The third reason: starting a community where members may, else reading along without an account. */
export type ThirdReason = 'create' | 'read';

export const thirdReason = (membersCanCreateCommunities: boolean): ThirdReason => (membersCanCreateCommunities ? 'create' : 'read');

// TODO(community-creation lane): read the coming setting that opens community creation to members.
// Today only site admins create communities, so the welcome offers reading along instead.
export const membersCanCreateCommunities = false;

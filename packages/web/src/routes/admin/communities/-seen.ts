import { pageNames } from '../../../shell/browser-names.ts';

// The list of communities added whose outcome this browser's admin has seen (Done), by its id, in a cookie: the server
// then leaves it out of the page. One is enough, as only an admin's newest list is offered, and for a day, as it is.

const oneDay = 24 * 60 * 60;

export const seenCookie = (id: string, secure: boolean) =>
  `${pageNames().addSeen}=${id}; Path=/; Max-Age=${oneDay}; SameSite=Lax${secure ? '; Secure' : ''}`;

/** The id a Cookie header holds. */
export function parseSeen(cookieHeader: string | null | undefined): string | undefined {
  const start = `${pageNames().addSeen}=`;
  return cookieHeader
    ?.split(';')
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(start))
    ?.slice(start.length);
}

export function storeSeen(id: string) {
  document.cookie = seenCookie(id, window.location.protocol === 'https:');
}

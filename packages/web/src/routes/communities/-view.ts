import { isCommunityView, type CommunityView } from '@feddit-core/ui/components/community-list';
import { pageNames } from '../../shell/browser-names.ts';

// The directory's List or Cards: a display choice kept in this browser, in a cookie of the directory's
// own, so the server draws the page in it and a reload moves nothing. The page writes it itself.

const oneYear = 365 * 24 * 60 * 60;

/** The view a Cookie header names; List for anything else. */
export function parseViewCookie(cookieHeader: string | null | undefined): CommunityView {
  const name = pageNames().directoryView;
  const raw = cookieHeader
    ?.split(';')
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  return isCommunityView(raw) ? raw : 'list';
}

/** Keeps the choice for a year; List, the default, clears it. */
export function storeView(view: CommunityView) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  const value = view === 'list' ? '' : view;
  document.cookie = `${pageNames().directoryView}=${value}; Path=/; Max-Age=${value ? oneYear : 0}; SameSite=Lax${secure}`;
}

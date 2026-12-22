import { getRouteApi } from '@tanstack/react-router';
import { translate, type Area, type MessageKey } from './translate.ts';

const root = getRouteApi('__root__');

/**
 * The request locale (server-detected) and a translator bound to it. Every message may name the
 * site by its address with `{siteHost}`; a caller's own params win.
 */
export function useTranslate() {
  const { locale, shell } = root.useLoaderData();
  return {
    locale,
    t: <A extends Area>(area: A, key: MessageKey<A>, params?: Record<string, string | number>) =>
      translate(locale, area, key, { siteHost: shell.siteHost, ...params }),
  };
}

import { useChildMatches, useRouterState } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import type { useTranslate } from '../i18n/use-translate.ts';
import { ownHeader } from './view-header.tsx';

type Translate = ReturnType<typeof useTranslate>['t'];

/**
 * A page in an area whose layout route draws the page's frame (admin/route.tsx, settings/route.tsx): the <main>,
 * the bar with the page's name and the area's tab column. The layout stays mounted from one of its pages to the
 * next, so the column does too, and its selected mark slides to the new tab. The page renders only what goes
 * beside the tabs, and its loading host (pendingComponent) only the shapes that stand in for that.
 */
export interface AreaPage {
  /** The page's name, the h1 in the bar; from its address's params where they name it (the page editor's). */
  title: (t: Translate, params: Readonly<Record<string, string>>) => string;
  /** The area's own page (/admin, /settings): its tabs as a list, a phone's way in (TabColumn's `list`). */
  list?: boolean;
  /** A top destination (the report queue): its bar has no Back. */
  root?: boolean;
  /** What the page shows in the right rail, drawn beside the area's <main> once the page's data has come. */
  rail?: ComponentType;
}

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** The page's part in its area's frame (area-page.ts). */
    areaPage?: AreaPage;
  }
}

/** The route option for a page in an area: the layout draws its view header (so the shell leaves its own out). */
export const areaPage = (page: AreaPage) => ({ ...ownHeader, areaPage: page });

/**
 * For an area's layout: the page it frames, with its address's params, `busy` while its loading host stands in
 * for it, and `loaded` once its data has come. Undefined while the shell shows its error or not-found page in the
 * page's place (it draws its own <main>, under the shell's default bar), which the layout leaves unframed.
 */
export function useAreaPage() {
  const leaf = useChildMatches({ select: (matches) => matches.at(-1) });
  const notFound = useRouterState({ select: (state) => state.matches.some((match) => match._notFound) });
  const page = leaf?.staticData.areaPage;
  if (!leaf || !page || notFound || (leaf.status !== 'success' && leaf.status !== 'pending')) return undefined;
  return { ...page, params: leaf.params, busy: leaf.status === 'pending', loaded: leaf.status === 'success' };
}

import { useState } from 'react';

/** The part of a route match the hook reads (useMatch's result). */
interface PageMatch<TData, TSearch> {
  status: string;
  loaderData?: TData;
  search: TSearch;
}

/** What a tabbed page's layout draws: the page from `data`, its tabs at `search`, its list's loading host while `busy`. */
export type KeptPage<TData, TSearch> = { data: TData; search: TSearch; busy: boolean };

/**
 * For a page whose tabs each load their own data (a profile's tabs and sort, the inbox's filters): its layout route
 * draws the whole page from what its index route loaded, and while the next tab's data loads, from the last data it
 * had, so the header and the tab row stay mounted. The row's mark slides to the pressed tab (its tabs follow
 * `search`, the address being loaded) and focus stays on it. While `busy` the layout puts its <Outlet /> where the
 * list goes: there the index route's loading host (pendingComponent) stands in for the list alone.
 *
 * `match` is the index route's match (useMatch with shouldThrow false). `key` is what must not change for the last
 * data to stand in, read from that same match (a profile's handle, its params), so one person's header never shows
 * over another's loading list. 'loading' when there is no data to stand in yet (the layout draws the whole page's
 * loading host), undefined when the index route is not what is shown (another child, an error or a not-found page:
 * the layout leaves its <Outlet /> bare).
 */
export function useKeptPage<TData, TSearch>(
  match: PageMatch<TData, TSearch> | undefined,
  key = '',
): KeptPage<TData, TSearch> | 'loading' | undefined {
  const [kept, setKept] = useState<{ key: string; data: TData }>();
  const loaded = match?.status === 'success' ? match.loaderData : undefined;
  // Kept from render to render (React's pattern for state that follows a prop): set during render, redrawn at once.
  if (loaded !== undefined && (kept?.data !== loaded || kept.key !== key)) setKept({ key, data: loaded });
  // Another child is shown (an edit page, the moderators): what the page had may be out of date on the way back.
  if (!match && kept !== undefined) setKept(undefined);
  if (!match) return undefined;
  if (loaded !== undefined) return { data: loaded, search: match.search, busy: false };
  if (match.status !== 'pending') return undefined;
  return kept?.key === key ? { data: kept.data, search: match.search, busy: true } : 'loading';
}

/**
 * State that belongs to one view of a kept page (its tab, sort, filter and page, as `at` names it): a notice about a
 * press made there. It goes back to `initial` when the page shows another view, and stays there on a return; a value
 * set from a view the reader has left (an answer that came late) is dropped.
 */
export function useViewState<T>(at: string, initial: T): [T, (value: T) => void] {
  const [state, setState] = useState({ at, value: initial });
  if (state.at !== at) setState({ at, value: initial });
  // A setter from a view the reader has left changes nothing, so a late answer never clears the current view's value.
  return [state.at === at ? state.value : initial, (value) => setState((now) => (now.at === at ? { at, value } : now))];
}

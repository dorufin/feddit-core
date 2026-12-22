import { useRouterState } from '@tanstack/react-router';

/**
 * Where a form's answer lands without scripts: this page as the reader has it (the thread's sort and page
 * among its query), less an `error` an earlier answer left, so it is not shown again. The hash stays out
 * (the server never sees it, so the form would differ between the server and the browser). Past the
 * endpoint's 2,000 characters (saved/-post.ts), `page`, the page's own path. The endpoints check it is a path here (safeRedirect).
 */
export function useBack(page: string): string {
  const here = useRouterState({ select: ({ location }) => `${location.pathname}${location.searchStr}` });
  const url = new URL(here, 'http://here.invalid');
  url.searchParams.delete('error');
  const back = `${url.pathname}${url.search}`;
  return back.length <= 2000 ? back : page;
}

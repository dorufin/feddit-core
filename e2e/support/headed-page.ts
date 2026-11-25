import type { APIRequestContext } from '@playwright/test';

/**
 * A page whose name is a heading in the page, which the shell's default bar shows only once that heading has
 * scrolled under it: a community's (the first the directory lists). Null when the database holds none. A page
 * whose name is no part of its content (a settings tab, a form, /about) has it in the bar from the start.
 */
export async function headedPage(request: APIRequestContext): Promise<string | null> {
  const html = await (await request.get('/communities')).text();
  return /href="(\/c\/[^"/?#]+)"/.exec(html)?.[1] ?? null;
}

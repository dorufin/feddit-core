import { type } from 'arktype';
import { customPageAddressMax, customPagesMax, customPageShown, customPageTitleMax } from '../custom-pages.ts';
import { Handle, Id, Timestamp } from './wire.ts';

// /api/v1/admin/custom-pages: the pages an admin writes in HTML, CSS and JavaScript, each at an address of its own.

const Shown = type.enumerated(...customPageShown);

export const CustomPageSummary = type({
  id: Id,
  title: 'string',
  /** The first and only segment of the page's path: `events` is at /events. */
  address: 'string',
  /** inside: in the site's own frame; full: alone in the window. */
  shown: Shown,
  /** Live as written, live with changes not yet published, or not live. */
  status: "'published' | 'changed' | 'draft'",
  /** The draft's version: a save or a publish names the one it was made from. */
  version: 'number.integer >= 1',
  /** What visitors get, and who published it when; null while the page is not live. */
  published: type({ title: 'string', address: 'string', at: Timestamp, by: Handle.or('null') }).or('null'),
  edited: { at: Timestamp, by: Handle.or('null') },
});

export const CustomPageList = type({ items: CustomPageSummary.array().atMostLength(customPagesMax) });

/** A page with its draft's code. */
export const CustomPageDetail = CustomPageSummary.and({ code: 'string' });

export const CustomPageParams = type({ '+': 'reject', id: Id });

// The code's limit is 256 KB of UTF-8, which core counts (custom_page.too_large).
const draft = {
  title: `1 <= string <= ${customPageTitleMax}`,
  address: `1 <= string <= ${customPageAddressMax}`,
  shown: Shown,
  code: 'string',
} as const;

export const CustomPageCreateBody = type({ '+': 'reject', ...draft });

/** The whole draft, and the version it was made from: an older one is refused (custom_page.changed). */
export const CustomPageSaveBody = type({ '+': 'reject', ...draft, version: 'number.integer >= 1' });

/** The version to put live: one saved over since is refused (custom_page.changed). */
export const CustomPagePublishBody = type({ '+': 'reject', version: 'number.integer >= 1' });

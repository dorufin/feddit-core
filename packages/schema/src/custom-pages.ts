import { customCodeMaxBytes } from './custom-code.ts';

// Custom pages (admin's Pages tab): pages an admin writes in HTML, CSS and JavaScript, each at an address of its own.
// Pure, so the editor in the browser checks what the server checks. Which addresses are free: core custom-pages/address.ts.

/** Where a page is shown: in the site's own frame, between its header and sidebar, or alone in the window. */
export const customPageShown = ['inside', 'full'] as const;
export type CustomPageShown = (typeof customPageShown)[number];

export const customPageTitleMax = 120;
export const customPageAddressMax = 64;
/** The code's limit in bytes of UTF-8, custom code's own. */
export const customPageMaxBytes = customCodeMaxBytes;
export const customPagesMax = 100;

/** An address's form: lower-case letters and digits, with single dashes between them. */
export const customPageAddressForm = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Where a page stands: live as written, live with changes nobody sees yet, or not live. */
export type CustomPageStatus = 'published' | 'changed' | 'draft';

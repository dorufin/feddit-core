// Custom pages (core custom-pages/): why a save, a publish or an unpublish is refused. A page that does not exist is
// target.not_found.
export const refusals = {
  'custom_page.invalid': 'The title is not 1 to 120 characters of text, or the code holds a character that cannot be stored.',
  'custom_page.too_large': 'The code is over 256 KB.',
  'custom_page.address_invalid': 'The address is not 1 to 64 lower-case letters, digits and single dashes.',
  'custom_page.address_reserved': 'The site uses this address itself, or keeps it for later.',
  'custom_page.address_taken': 'Another custom page has this address, live or in its draft.',
  'custom_page.limit': 'The site has 100 custom pages, the most it can have.',
  'custom_page.changed': 'The page was saved by someone else after the version this change was made from.',
  'custom_page.not_published': 'The page is not published.',
};

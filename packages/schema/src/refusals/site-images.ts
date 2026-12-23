// Why a site logo or favicon is refused (core settings/site-images.ts): one reason for each thing that can be wrong
// with the file, so a form can say it.
export const refusals = {
  'site_image.too_large': 'The file is over 1 MB.',
  'site_image.unsupported_type': 'The file is not a PNG, JPEG or WebP image, whatever its name or declared type says.',
  'site_image.favicon_not_png': 'A favicon must be a PNG.',
  'site_image.invalid': 'The image file is damaged, cut short or not well formed.',
  'site_image.dimensions_too_large': 'The image is over 8192 pixels a side or 40 million pixels in all.',
  'site_image.animated': 'The image is animated.',
  'site_image.favicon_not_square': 'A favicon must be as wide as it is high.',
  'site_image.favicon_too_small': 'A favicon must be at least 180 by 180 pixels.',
};

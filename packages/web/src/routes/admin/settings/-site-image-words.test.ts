import { refusals } from '@feddit-core/schema/refusals/site-images';
import { siteImageMaxBytes } from '@feddit-core/schema/site-images';
import { expect, test } from 'vitest';
import { translate } from '../../../i18n/translate.ts';
import { isSiteImageRefusal, refusalKey, refusedUnsent } from './-site-image-words.ts';

test('every reason a picture is refused has words of its own, and any other reason one line', () => {
  const words = Object.keys(refusals).map((reason) => {
    expect(isSiteImageRefusal(reason), reason).toBe(true);
    return translate('en', 'admin', refusalKey(reason));
  });
  expect(new Set(words).size).toBe(8);
  for (const reason of ['generic', 'toString', '<b>x</b>']) {
    expect(isSiteImageRefusal(reason)).toBe(false);
    expect(translate('en', 'admin', refusalKey(reason))).toBe('Nothing was saved. Try again.');
  }
});

test('a file is stopped before it is sent only for what the browser knows of it, by the reason core would give', () => {
  const file = (type: string, size = 10) => ({ type, size });
  expect(refusedUnsent('logo', file('image/gif', siteImageMaxBytes + 1))).toBe('site_image.too_large');
  expect(refusedUnsent('logo', file('image/webp', siteImageMaxBytes))).toBeNull();
  expect(refusedUnsent('logo_dark', file('image/svg+xml'))).toBe('site_image.unsupported_type');
  expect(refusedUnsent('favicon', file('image/webp'))).toBe('site_image.favicon_not_png');
  expect(refusedUnsent('favicon', file(''))).toBeNull();
});

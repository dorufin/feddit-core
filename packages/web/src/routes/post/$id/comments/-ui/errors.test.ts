import { expect, test } from 'vitest';
import { catalogues } from '../../../../../registry/i18n.gen.ts';
import { asCommentError, commentErrors, errorKey } from './errors.ts';

test('every code the comment forms show has a message', () => {
  for (const code of commentErrors) expect(catalogues.comments.en[errorKey(code)], code).toBeTruthy();
});

test('posting paused for the site is its own message, not the generic one', () => {
  expect(asCommentError('site.disabled')).toBe('site.disabled');
  expect(catalogues.comments.en[errorKey('site.disabled')]).toMatch(/paused/);
});

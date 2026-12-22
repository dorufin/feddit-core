import { expect, test, vi } from 'vitest';
import { translate, translatePlural } from './translate.ts';

// A second language beside English, as a shipped one would be: made up here, so the lookup is tested whatever ships.
vi.mock('../registry/i18n.gen.ts', () => ({
  catalogues: {
    ui: {
      en: { 'post.share': 'Share', 'post.hide': 'Hide', 'post.comments.one': '{count} comment', 'post.comments.other': '{count} comments' },
      pl: { 'post.share': '[pl] Share', 'post.comments.few': '[pl few] {count}', 'post.comments.other': '[pl other] {count}' },
    },
  },
}));

test('a message is in the locale’s language, else in English', () => {
  expect(translate('pl-PL', 'ui', 'post.share')).toBe('[pl] Share');
  expect(translate('pl-PL', 'ui', 'post.hide')).toBe('Hide');
  expect(translate('fr-FR', 'ui', 'post.share')).toBe('Share');
});

test('a plural message takes the form and the number format of its language', () => {
  expect(translatePlural('pl-PL', 'ui', 'post.comments', 3)).toBe('[pl few] 3');
  expect(translatePlural('pl-PL', 'ui', 'post.comments', 12345)).toBe('[pl other] 12\u00a0345');
  expect(translatePlural('en-US', 'ui', 'post.comments', 1)).toBe('1 comment');
});

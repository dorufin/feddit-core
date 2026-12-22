import { MUXUI_DEFAULT_LABELS } from '@feddit-core/ui/locale';
import { expect, test } from 'vitest';
import { catalogues } from '../registry/i18n.gen.ts';
import { muxLabels } from '../shell/labels.ts';
import { SUPPORTED_LOCALES } from './negotiate.ts';
import { translatePlural } from './translate.ts';

type Catalogue = Record<string, Record<string, string>>;
const shipped = SUPPORTED_LOCALES.map((locale) => new Intl.Locale(locale).language);

/** What keeps a catalogue from being complete in exactly `languages`: a language too many, or an English key one lacks. */
const gaps = (catalogue: Catalogue, languages: string[]) => [
  ...Object.keys(catalogue).filter((language) => !languages.includes(language)),
  ...languages.flatMap((language) =>
    Object.keys(catalogue.en ?? {})
      .filter((key) => !catalogue[language]?.[key])
      .map((key) => `${language}: ${key}`),
  ),
];

test.each(Object.entries<Catalogue>(catalogues))('the %s catalogue has every shipped language, complete, and no other', (_, catalogue) => {
  expect(Object.keys(catalogue.en ?? {})).not.toEqual([]);
  expect(gaps(catalogue, shipped)).toEqual([]);
});

test('that check catches a missing language, a missing key and a language that is not shipped', () => {
  expect(gaps({ en: { a: 'A', b: 'B' }, fr: { a: 'A' } }, ['en', 'fr'])).toEqual(['fr: b']);
  expect(gaps({ en: { a: 'A' } }, ['en', 'fr'])).toEqual(['fr: a']);
  expect(gaps({ en: { a: 'A' }, fr: { a: 'A' } }, ['en'])).toEqual(['fr']);
});

test('plural messages pick their form by the locale and format the count', () => {
  expect(translatePlural('en-US', 'ui', 'post.comments', 1)).toBe('1 comment');
  expect(translatePlural('en-US', 'ui', 'post.comments', 1234)).toBe('1,234 comments');
});

// Mux UI's own strings (shell/labels.ts): each `mux.<key>` is a Mux label whose English is Mux's default, so a
// translation beside it says what Mux shows. A changed default fails here, to have its translations checked.
test('the ui catalogue’s mux.* entries are Mux labels, in English as Mux writes them', () => {
  const defaults: Record<string, unknown> = MUXUI_DEFAULT_LABELS;
  const english = Object.entries(catalogues.ui.en).filter(([key]) => key.startsWith('mux.'));
  expect(english.length).toBeGreaterThan(0);
  for (const [key, value] of english) expect(value, key).toBe(defaults[key.slice('mux.'.length)]);
});

test('Mux gets one table for another language, kept between renders, and none for English', () => {
  expect(muxLabels('en-US')).toBeUndefined();
  const french = muxLabels('fr-FR');
  // No French is shipped, so its words are the catalogue's English.
  expect(french?.dialogClose).toBe(catalogues.ui.en['mux.dialogClose']);
  expect(muxLabels('fr-FR')).toBe(french);
});

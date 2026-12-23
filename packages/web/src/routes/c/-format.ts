// Dates and language names for the community pages, formatted once in the loader so hydration
// formats nothing (no client Intl at hydration).

/** "2 Jun 2023", by the UTC calendar. */
export const dateText = (locale: string, iso: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso));

/** A language's name in the locale; the code itself when the platform has none. */
export function languageName(locale: string, code: string): string {
  try {
    return new Intl.DisplayNames(locale, { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

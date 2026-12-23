/** A language's name in the locale, made in the loader so hydration formats nothing; the code itself when the platform has none. */
export function languageName(locale: string, code: string): string {
  try {
    return new Intl.DisplayNames(locale, { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

const hasControlCharacter = (text: string) => [...text].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f);

/** One slash, then not a slash or a backslash, and no backslash or control character anywhere. */
export const onePath = (path: string) => /^\/(?![/\\])/.test(path) && !path.includes('\\') && !hasControlCharacter(path);

/**
 * Whether a parsed address's `pathname` still names a page of this site when it is used alone. `//evil.example` does
 * not: an address of this site may have that path, which by itself is another site's address. Its escapes are decoded
 * too, since a router that decodes `/%2Fevil.example` would read the same thing.
 */
export function isSitePath(pathname: string): boolean {
  try {
    return onePath(pathname) && onePath(decodeURIComponent(pathname));
  } catch {
    return false;
  }
}

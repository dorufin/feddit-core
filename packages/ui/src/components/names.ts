// The plain half of handle.tsx: text in, text out, for code that draws nothing (the API and its OpenAPI export run in plain
// node, which loads no .tsx).

// Names and hosts from other servers can carry directional controls (embeddings, overrides,
// isolates and marks) that would reorder the text around them: `jun<U+202E>...@evil.example`
// could be drawn to read as another account on another server. Escapes only in this file.
const bidiControls = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/g;

/**
 * `text` with every directional control character replaced, for display only: by an interrobang
 * (U+203D) by default, so a handle that carries one looks different from the account it imitates.
 * Not U+FFFD: the Inter Latin slice the pages load has no glyph for it, so drawing one fetched the
 * whole font file. Links and lookups keep the exact value.
 */
export function neutraliseBidi(text: string, replacement = '\u203D'): string {
  return text.replace(bidiControls, replacement);
}

/** The host of a handle, what follows its last `@` (`lemmy.world` for `news@lemmy.world`), or '' for a local handle. */
export function handleHost(handle: string): string {
  const at = handle.lastIndexOf('@');
  return at < 0 ? '' : handle.slice(at + 1);
}

/** What draws nothing: spaces, controls, zero-width characters, the Hangul fillers, and Braille's blank cell. */
const unseen = /[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\u2800]/gu;

export type NamedActor = { displayName: string | null; name: string };

/** A community's or a person's own name without its directional controls, or the short one in its handle when it has none to see. */
export function actorName({ displayName, name }: NamedActor): string {
  const own = neutraliseBidi(displayName ?? '', '').trim();
  return own.replace(unseen, '') ? own : neutraliseBidi(name, '');
}

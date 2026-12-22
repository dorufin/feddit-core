// The patterns of the setting registration.disallowed_names: names nobody may sign up with or give a
// community they make. Core enforces them and the admin Settings page explains them, both with this
// module. A pattern is letters, numbers and underscores, with * for any characters, none included.

/** The most patterns the setting holds. */
export const DISALLOWED_NAMES_MAX = 500;
/** The most characters a pattern has besides its *s: as many as the longest name. */
const PATTERN_MAX = 50;

/** A pattern as the setting stores it. A run of *s means what one does, so one is kept: a stored pattern is then never long. */
export const storedPattern = (typed: string): string => typed.trim().toLowerCase().replace(/\*+/g, '*');

/** What keeps a pattern off the list: it covers every name, or has a space, too many characters, or one no name has. */
export type PatternProblem = { kind: 'every' | 'space' | 'long' } | { kind: 'character'; character: string };

export function patternProblem(pattern: string): PatternProblem | null {
  const text = pattern.trim().replaceAll('*', '');
  if (!text) return { kind: 'every' };
  if (/\s/.test(text)) return { kind: 'space' };
  if (text.length > PATTERN_MAX) return { kind: 'long' };
  const character = /[^A-Za-z0-9_]/u.exec(text)?.[0];
  return character === undefined ? null : { kind: 'character', character };
}

/**
 * Whether a pattern covers a name, in any case. No regular expression is built from the pattern: each
 * part between *s is looked for once, after the one before it, so no pattern can make this slow.
 */
function covers(pattern: string, name: string): boolean {
  const [first = '', ...rest] = pattern.toLowerCase().split('*');
  const text = name.toLowerCase();
  const last = rest.pop();
  if (last === undefined) return text === first;
  const end = text.length - last.length;
  if (end < first.length || !text.startsWith(first) || !text.endsWith(last)) return false;
  let at = first.length;
  for (const part of rest) {
    const found = text.indexOf(part, at);
    if (found === -1 || found + part.length > end) return false;
    at = found + part.length;
  }
  return true;
}

/** The first of `patterns` that covers `name`; undefined when none does. */
export const disallowedBy = (name: string, patterns: readonly string[]): string | undefined =>
  patterns.find((pattern) => covers(pattern, name));

/** How a pattern covers names, with its text as written: mayor, *staff*, town*, *crier, or m*r (any other shape). */
export function patternShape(pattern: string): { kind: 'whole' | 'contains' | 'starts' | 'ends' | 'matches'; text: string } {
  const text = pattern.replace(/^\*+|\*+$/g, '');
  if (text.includes('*')) return { kind: 'matches', text: pattern };
  const [before, after] = [pattern.startsWith('*'), pattern.endsWith('*')];
  return { kind: before ? (after ? 'contains' : 'ends') : after ? 'starts' : 'whole', text };
}

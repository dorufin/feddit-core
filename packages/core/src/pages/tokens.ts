/** A `{{TOKEN}}` in a page's Markdown: operator details and dates the shipped legal texts leave to be filled. */
const TOKEN = /\{\{[A-Z0-9_]+\}\}/g;

/** The tokens publishing fills itself; every other one is still a gap the admin must write over. */
export type TokenValues = {
  OPERATOR_NAME: string;
  POSTAL_ADDRESS: string;
  JURISDICTION: string;
  /** Who the operator is ("an individual resident in …"). */
  OPERATOR_DESCRIPTION: string;
  /** The hosting provider and its country. */
  HOSTING_PROVIDER_AND_LOCATION: string;
  /** Where a previous instance's archive is kept until it is deleted. */
  PIEFED_ARCHIVE_LOCATION: string;
  /** Whether the operator's privacy law applies: a paragraph. */
  PRIVACY_LAW_COVERAGE: string;
  /** The online-safety law behind the moderation policy's removal deadlines. */
  ONLINE_SAFETY_LAW: string;
  /** Where people can complain to the online-safety regulator. */
  ONLINE_SAFETY_REGULATOR: string;
  /** The regulator's view of self-declared age, as a clause. */
  AGE_ASSURANCE_GUIDANCE: string;
  /** The age-restriction law the under-16 policy cites. */
  AGE_RESTRICTION_LAW: string;
  CONTACT_EMAIL: string;
  /** UTC `YYYY-MM-DD` of the moment of publishing. */
  EFFECTIVE_DATE: string;
};

/** The distinct tokens in `text`, in order of appearance. */
export const tokensIn = (text: string): string[] => [...new Set(text.match(TOKEN) ?? [])];

/**
 * `text` with the known tokens that have a value filled in, in one pass (a value is never filled
 * again), and every token the result still holds: the unknown ones, the known ones whose value
 * is empty, and any a value brought in (an operator detail that is or contains `{{TOKEN}}`, or
 * completes one with the text beside it). Publishing refuses while any stand, so a placeholder
 * never reaches visitors, whichever way it got there.
 */
export function fillTokens(text: string, values: TokenValues): { text: string; unresolved: string[] } {
  const filled = text.replace(TOKEN, (token) => {
    const value = Object.hasOwn(values, token.slice(2, -2)) ? values[token.slice(2, -2) as keyof TokenValues] : '';
    return value.trim() === '' ? token : value;
  });
  return { text: filled, unresolved: tokensIn(filled) };
}

/** A postal address on one line, for running text: its lines joined with commas. */
export const oneLine = (address: string) =>
  address
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(', ');

/** The UTC date of `at` as `YYYY-MM-DD`. */
export const utcDate = (at: Date) => at.toISOString().slice(0, 10);

import type { RefusalReason } from '@feddit-core/schema/refusal';
import { siteSettings as contract } from '@feddit-core/schema/site-settings';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { forNoKeyUpdate, forShare } from '../authz/policy.ts';
import type { Queryable } from '../db/read.ts';
import { siteSettings } from '../db/tables/site.ts';
import { oneLine, fillTokens, utcDate } from './tokens.ts';
import { pages } from './tables.ts';

/** The setting keys that fill the tokens. */
const operatorKeys = [
  'operator.name',
  'operator.address',
  'operator.jurisdiction',
  'operator.description',
  'operator.hosting',
  'operator.archive_location',
  'legal.privacy_law_coverage',
  'legal.online_safety_law',
  'legal.online_safety_regulator',
  'legal.age_assurance_guidance',
  'legal.age_restriction_law',
  'contact.email',
] as const;

/** The operator's details as stored (the contract default when a row is missing), read FOR SHARE in key order under `lock` so a change to them waits for a publish in flight. */
async function operatorDetails(db: Queryable, lock: boolean) {
  const rows = await forShare(
    db
      .select({ key: siteSettings.key, value: siteSettings.value })
      .from(siteSettings)
      .where(inArray(siteSettings.key, [...operatorKeys]))
      // Key order by code point, as the settings writer (settings/write.ts) sorts and locks them, so the two cannot deadlock.
      .orderBy(sql`${siteSettings.key} collate "C"`),
    lock,
  );
  const stored = new Map(rows.map(({ key, value }) => [key, value]));
  const read = <K extends (typeof operatorKeys)[number]>(key: K) =>
    stored.has(key) ? contract[key].schema.assert(stored.get(key)) : contract[key].default;
  return {
    name: read('operator.name'),
    address: read('operator.address'),
    jurisdiction: read('operator.jurisdiction'),
    description: read('operator.description'),
    hosting: read('operator.hosting'),
    archiveLocation: read('operator.archive_location'),
    privacyLawCoverage: read('legal.privacy_law_coverage'),
    onlineSafetyLaw: read('legal.online_safety_law'),
    onlineSafetyRegulator: read('legal.online_safety_regulator'),
    ageAssuranceGuidance: read('legal.age_assurance_guidance'),
    ageRestrictionLaw: read('legal.age_restriction_law'),
    email: read('contact.email'),
  };
}

/**
 * What publishing a draft would put live: its title and Markdown with the operator's details
 * and the date filled in, or the reason it cannot be published. The draft row is read FOR NO
 * KEY UPDATE under `lock` (publishing and unpublishing update it) and the details FOR SHARE,
 * so neither a save nor a change of details slips in between the check and the write.
 */
export async function prepareRevision(
  db: Queryable,
  page: { slug: string; language: string },
  lock: boolean,
  now = new Date(),
): Promise<{ ok: true; title: string; bodyMd: string } | { ok: false; reason: RefusalReason; unresolved: string[] }> {
  const [draft] = await forNoKeyUpdate(
    db
      .select({ title: pages.title, bodyMd: pages.bodyMd })
      .from(pages)
      .where(and(eq(pages.slug, page.slug), eq(pages.language, page.language))),
    lock,
  );
  if (!draft) return { ok: false, reason: 'target.not_found', unresolved: [] };
  const operator = await operatorDetails(db, lock);
  const values = {
    OPERATOR_NAME: operator.name,
    POSTAL_ADDRESS: oneLine(operator.address),
    JURISDICTION: operator.jurisdiction,
    OPERATOR_DESCRIPTION: operator.description,
    HOSTING_PROVIDER_AND_LOCATION: operator.hosting,
    PIEFED_ARCHIVE_LOCATION: operator.archiveLocation,
    // A paragraph of its own in the privacy policy, so its line breaks stay; the others sit inside a sentence.
    PRIVACY_LAW_COVERAGE: operator.privacyLawCoverage.trim(),
    ONLINE_SAFETY_LAW: oneLine(operator.onlineSafetyLaw),
    ONLINE_SAFETY_REGULATOR: oneLine(operator.onlineSafetyRegulator),
    AGE_ASSURANCE_GUIDANCE: oneLine(operator.ageAssuranceGuidance),
    AGE_RESTRICTION_LAW: oneLine(operator.ageRestrictionLaw),
    CONTACT_EMAIL: operator.email,
    EFFECTIVE_DATE: utcDate(now),
  };
  const title = fillTokens(draft.title, values);
  const body = fillTokens(draft.bodyMd, values);
  const unresolved = [...new Set([...title.unresolved, ...body.unresolved])];
  if (unresolved.length > 0) return { ok: false, reason: 'page.unresolved_tokens', unresolved };
  return { ok: true, title: title.text, bodyMd: body.text };
}

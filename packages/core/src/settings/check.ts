import { patternProblem, storedPattern } from '@feddit-core/schema/disallowed-names';
import { siteSettings as contract, type SiteSettingKey, type SiteSettingValue } from '@feddit-core/schema/site-settings';
import { type } from 'arktype';
import { storable } from '../storable.ts';

// What a site settings change must pass before write.ts writes it. Pure (the contract and ArkType only), so the
// admin form in the browser runs the same check and never disagrees with the server.

/** Some keys of the site settings contract, each with a value of that key's type. */
export type SettingsPatch = { [K in SiteSettingKey]?: SiteSettingValue<K> };

const isKey = (key: string): key is SiteSettingKey => Object.hasOwn(contract, key);

// A host as instances.domain stores it: lowercase labels, an optional port for lab hosts.
const DOMAIN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/;

/**
 * The value as stored: text trimmed, the trusted instances as lowercase, unique domains and the
 * disallowed names as lowercase, unique patterns.
 * What cannot be normalised passes through for the contract schema to refuse.
 */
function normalised(key: SiteSettingKey, value: unknown): unknown {
  if (typeof value === 'string') return value.trim();
  if (key === 'modlog.trusted_instances' && Array.isArray(value))
    return [...new Set(value.map((entry) => (typeof entry === 'string' ? entry.trim().toLowerCase() : entry)))];
  if (key === 'registration.disallowed_names' && Array.isArray(value))
    return [...new Set(value.map((entry) => (typeof entry === 'string' ? storedPattern(entry) : entry)))].filter((entry) => entry !== '');
  return value;
}

/** Whether every string in `value` is one the database can store (storable.ts): a jsonb value holds no NUL either. */
const storableDeep = (value: unknown): boolean =>
  typeof value === 'string'
    ? storable.allows(value)
    : typeof value === 'object' && value !== null
      ? Object.values(value).every(storableDeep)
      : true;

function passes(key: SiteSettingKey, value: unknown): boolean {
  if (contract[key].schema(value) instanceof type.errors || !storableDeep(value)) return false;
  if (key === 'modlog.trusted_instances') return (value as string[]).every((domain) => DOMAIN.test(domain));
  if (key === 'registration.disallowed_names') return !(value as string[]).some(patternProblem);
  return true;
}

/** A patch's keys in sorted order: each good one with its value as stored, and the ones that are unknown or fail their contract. */
export function checkSettings(patch: SettingsPatch): { entries: [SiteSettingKey, unknown][]; invalid: string[] } {
  const entries: [SiteSettingKey, unknown][] = [];
  const invalid: string[] = [];
  for (const key of Object.keys(patch).sort()) {
    const value = isKey(key) ? normalised(key, patch[key]) : undefined;
    if (isKey(key) && passes(key, value)) entries.push([key, value]);
    else invalid.push(key);
  }
  return { entries, invalid };
}

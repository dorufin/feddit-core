import { type } from 'arktype';
import { InternalPath } from './banner.ts';
import {
  builtinItemGroups,
  builtinSectionIds,
  isBuiltinId,
  isBuiltinItemId,
  sidebarAudiences,
  topGroup,
  type SidebarEntry,
  type SidebarLayout,
} from './sidebar.ts';
import { sidebarIconNames } from './sidebar-icons.ts';

// The checks a sidebar layout meets before it is saved (core settings/sidebar.ts), and that the editor's item dialog
// runs as an address is typed. Kept apart from sidebar.ts, which the shell draws every page with.

/** The longest label a row or section takes, in characters. */
export const sidebarLabelMax = 40;
/** The longest address a link takes. */
export const sidebarHrefMax = 500;
/** At most this many sections of an admin's own, beside the three built-in ones. */
export const sidebarCustomSectionMax = 10;
/** At most this many rows in all, built-ins included (there are 13). */
export const sidebarEntryMax = 80;

// oxlint-disable-next-line no-control-regex -- the controls are what it finds
const control = /[\x00-\x1f\x7f-\x9f]/;
/** A label as an admin types it: trimmed, not empty, no control character. */
const Label = type(`1 <= string <= ${sidebarLabelMax}`).narrow((label) => label === label.trim() && !control.test(label));
/** A custom row's or section's id, chosen by the editor: one word of lower-case letters, digits and dashes. */
const Id = type(/^[a-z0-9][a-z0-9-]{0,31}$/);
const Icon = type.enumerated(...sidebarIconNames);
const Audience = type.enumerated(...sidebarAudiences);

/** An https address with a host, no credentials and nothing a browser would read past. */
const ExternalHref = type('string').narrow((href) => {
  if (/\s/.test(href) || control.test(href)) return false;
  const url = URL.parse(href);
  return url !== null && url.protocol === 'https:' && url.hostname !== '' && url.username === '' && url.password === '';
});

/** Where a link goes: `internal`, a path on this site; `external`, an https address; null for neither. */
export function sidebarHrefKind(href: string): 'internal' | 'external' | null {
  if (href.length === 0 || href.length > sidebarHrefMax) return null;
  if (!(InternalPath(href) instanceof type.errors)) return 'internal';
  if (!(ExternalHref(href) instanceof type.errors)) return 'external';
  return null;
}

const Href = type('string').narrow((href) => sidebarHrefKind(href) !== null);

const Entry = type({ '+': 'reject', kind: "'builtin'", id: Id, 'label?': Label, 'icon?': Icon.or('null'), 'hidden?': 'boolean' })
  .or({
    '+': 'reject',
    kind: "'link'",
    id: Id,
    label: Label,
    href: Href,
    'icon?': Icon,
    'newTab?': 'boolean',
    'audience?': Audience,
    'hidden?': 'boolean',
  })
  .or({ '+': 'reject', kind: "'divider'", id: Id, 'hidden?': 'boolean' });

const Section = type({ '+': 'reject', kind: "'builtin'", id: Id, 'label?': Label, 'hidden?': 'boolean', items: Entry.array() }).or({
  '+': 'reject',
  kind: "'custom'",
  id: Id,
  label: Label,
  'audience?': Audience,
  'hidden?': 'boolean',
  items: Entry.array(),
});

const Shape = type({ '+': 'reject', v: '1', top: Entry.array(), sections: Section.array() });

/** A layout as read back from storage: its shape only, so built-ins this code no longer has are dropped by the merge. */
export const SidebarLayoutShape = Shape.as<SidebarLayout>();

/**
 * Whether `input` may be saved, and why not: the shape (labels of 1 to 40 characters, a path or https address,
 * an icon from the bundled set), no id twice, each built-in known and in its own group (the feeds in the top items,
 * the queue in Moderation, the communities list and Browse in Communities, the pages in the site section), no
 * custom id that is a built-in's, at most 10 sections of an admin's own and 80 rows in all. Sections hold rows
 * only, so they nest one level.
 */
export function checkSidebarLayout(input: unknown): { ok: true; layout: SidebarLayout } | { ok: false; problem: string } {
  const shaped = SidebarLayoutShape(input);
  if (shaped instanceof type.errors) return { ok: false, problem: shaped.summary };
  const layout = shaped;
  const seen = new Set<string>();
  const once = (id: string) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  const entryProblem = (entry: SidebarEntry, group: string): string | null => {
    if (!once(entry.id)) return `${entry.id} is there twice`;
    if (entry.kind === 'builtin') {
      if (!isBuiltinItemId(entry.id)) return `${entry.id} is no built-in`;
      if (builtinItemGroups[entry.id] !== group) return `${entry.id} stays in ${builtinItemGroups[entry.id]}`;
    } else if (isBuiltinId(entry.id)) return `${entry.id} is a built-in's id`;
    return null;
  };
  let rows = 0;
  for (const entry of layout.top) {
    const problem = entryProblem(entry, topGroup);
    if (problem) return { ok: false, problem };
    rows++;
  }
  let custom = 0;
  for (const section of layout.sections) {
    if (!once(section.id)) return { ok: false, problem: `${section.id} is there twice` };
    if (section.kind === 'builtin' && !(builtinSectionIds as readonly string[]).includes(section.id))
      return { ok: false, problem: `${section.id} is no built-in section` };
    if (section.kind === 'custom') {
      if (isBuiltinId(section.id)) return { ok: false, problem: `${section.id} is a built-in's id` };
      custom++;
    }
    for (const entry of section.items) {
      const problem = entryProblem(entry, section.kind === 'builtin' ? section.id : '');
      if (problem) return { ok: false, problem };
      rows++;
    }
  }
  if (custom > sidebarCustomSectionMax) return { ok: false, problem: `more than ${sidebarCustomSectionMax} sections` };
  if (rows > sidebarEntryMax) return { ok: false, problem: `more than ${sidebarEntryMax} rows` };
  return { ok: true, layout };
}

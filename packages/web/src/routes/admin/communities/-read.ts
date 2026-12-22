import { readAdd, shownAdd } from '@feddit-core/core/home/adds';
import { readSiteAccount } from '@feddit-core/core/home/account';
import {
  countAdminCommunities,
  pageAdminCommunities,
  readAdminCommunity,
  type AdminCommunity,
  type CommunityPosition,
} from '@feddit-core/core/home/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import { readSetting } from '@feddit-core/core/settings/read';
import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { Uuid } from '@feddit-core/schema/ids';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { adminCommunity, homeAdd } from '../../../api/operations/_admin-home.ts';
import { createMarkdownRenderer } from '../../../server/markdown.ts';
import type { Add, CommunityRow, View } from './-shared.ts';

// The Communities tab's reads: core's own, as the admin API makes them, so each decides who may read it.

export const PER_PAGE = 20;
const QUIET_MS = 90 * 24 * 60 * 60 * 1000;

/** The row a page starts after; null for the first page, or for an address that names none. */
function positionOf(after: string | undefined): CommunityPosition | null {
  const [, members, id] = /^(\d{1,9})\.([0-9a-f-]{36})$/.exec(after ?? '') ?? [];
  return members && Uuid.allows(id) ? { members: Number(members), id } : null;
}

async function toRows(communities: readonly AdminCommunity[], host: string): Promise<CommunityRow[]> {
  const renderer = communities.some(({ iconUrl }) => iconUrl) ? await createMarkdownRenderer() : null;
  return communities.map((row) => {
    const shown = adminCommunity(row, host);
    return {
      ...shown,
      initial: avatarInitial(shown.title, '?'),
      iconSrc: renderer?.image(row.iconUrl, { kind: 'actor', id: row.actor.id, apId: row.actor.apId }, { avatar: true }) ?? null,
      quiet: row.lastPostAt !== null && Date.parse(row.lastPostAt) < Date.now() - QUIET_MS,
    };
  });
}

export async function readRow(viewer: ActingPrincipal, id: Uuid): Promise<CommunityRow | null> {
  const [read, { host }] = await Promise.all([readAdminCommunity(viewer, id), localHandles()]);
  if (!read.ok || !read.community) return null;
  return (await toRows([read.community], host))[0]!;
}

export async function readAdding(viewer: ActingPrincipal, id: string | undefined): Promise<Add | null> {
  if (!Uuid.allows(id)) return null;
  const [read, { host }] = await Promise.all([readAdd(viewer, id), localHandles()]);
  return read.ok && read.add ? homeAdd(read.add, host) : null;
}

/** The list the address names, or for an admin who comes back core's shownAdd, unless its outcome was `seen`. */
async function readShownAdd(viewer: ActingPrincipal, job: string | undefined, seen: string | undefined): Promise<Add | null> {
  const named = await readAdding(viewer, job);
  if (named) return named;
  const shown = await shownAdd(viewer);
  return shown.ok && shown.addId && shown.addId !== seen ? readAdding(viewer, shown.addId) : null;
}

/** Everything the tab shows at a view; null for anyone but an admin with two-factor. */
export async function readTab(viewer: ActingPrincipal, { show, q, after }: View, job?: string, seen?: string) {
  const [page, site, setting, add, { host }] = await Promise.all([
    pageAdminCommunities(viewer, { show, q, after: positionOf(after), limit: PER_PAGE }),
    readSiteAccount(viewer),
    readSetting('home.shows'),
    readShownAdd(viewer, job, seen),
    localHandles(),
  ]);
  if (!page.ok || !site.ok) return null;
  const all = q && page.counts ? await countAdminCommunities(viewer) : page;
  if (!all.ok) return null;
  const rows = page.communities.slice(0, PER_PAGE);
  const last = page.communities.length > PER_PAGE ? rows.at(-1) : undefined;
  return {
    host,
    homeShows: setting,
    /** The account that joins for this site, by name; null until the first add makes it. */
    account: site.account?.name ?? null,
    rows: await toRows(rows, host),
    next: last ? `${last.members}.${last.actor.id}` : null,
    /** How many each filter holds under the search; with the first page only, as core counts them. */
    counts: page.counts,
    /** The same with no search, for what a switch comes to. */
    totals: all.counts,
    add,
  };
}
export type Tab = NonNullable<Awaited<ReturnType<typeof readTab>>>;

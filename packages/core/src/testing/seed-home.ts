import { eq, sql } from 'drizzle-orm';
import { createSiteAccountAs } from '../home/account.ts';
import { homeCommunities } from '../home/tables.ts';
import { db } from '../db/read.ts';
import { siteSettings } from '../db/tables/site.ts';
import { writer } from '../db/write.ts';
import { admin } from './seed-az.ts';

// Seeds for the communities on Home (core home/). Test code only.

/** Which communities Home shows, as an admin saved it. */
export async function seedHomeShows(value: 'everything' | 'chosen') {
  await writer()
    .insert(siteSettings)
    .values({ key: 'home.shows', value })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value: sql`excluded.value` } });
}

/** Back to the default: no stored value. */
export const resetHomeShows = () => writer().delete(siteSettings).where(eq(siteSettings.key, 'home.shows'));

/** Remote communities on Home, with no join. */
export const seedOnHome = (...communities: { id: string }[]) =>
  writer()
    .insert(homeCommunities)
    .values(communities.map(({ id }) => ({ communityId: id })));

/** Nothing chosen. */
export const clearHome = () => writer().delete(homeCommunities);

/** The site account, made by the admin `actorId`. */
export async function seedSiteAccount(actorId: string, name = 'site') {
  const made = await createSiteAccountAs(admin(actorId), name);
  if (!made.ok) throw new Error(made.reason);
  return made.account;
}

export const homeIds = async () => (await db().select({ id: homeCommunities.communityId }).from(homeCommunities)).map(({ id }) => id);

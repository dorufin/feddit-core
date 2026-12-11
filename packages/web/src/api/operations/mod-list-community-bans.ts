import { readCommunityBans } from '@feddit-core/core/moderation/community-bans';
import { CommunityBanPage, CommunityBansQuery, IdParams } from '@feddit-core/schema/api/mod';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { decodeCursor, pageLimit, pageOf } from '../list.ts';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { refMaker } from './_mod.ts';

/** core's BanPosition: the last ban's created_at as Postgres prints it, and its person. */
const Position = type({ at: /^[0-9T:. +-]{10,40}$/, actorId: Uuid });

export const operation = defineOperation({
  method: 'GET',
  path: '/mod/communities/{id}/bans',
  scope: 'mod:read',
  summary: "The bans in force in a community, newest first (the community's moderators).",
  params: IdParams,
  query: CommunityBansQuery,
  response: CommunityBanPage,
  handle: async ({ caller, params, query }) => {
    const limit = pageLimit(query);
    const after = decodeCursor(Position, query.cursor);
    const { bans } = unwrap(await readCommunityBans(caller.principal, params.id, { after, limit }));
    const refs = await refMaker();
    const page = pageOf(bans, limit, (ban) => ban.position);
    return {
      items: page.items.map((ban) => ({
        person: refs.person(ban.person),
        reason: ban.reason,
        expiresAt: ban.expiresAt,
        createdAt: ban.createdAt,
        bannedBy: ban.bannedBy && refs.person(ban.bannedBy),
      })),
      nextCursor: page.nextCursor,
    };
  },
});

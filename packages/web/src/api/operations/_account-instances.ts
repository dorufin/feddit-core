import { resolveBlockTarget } from '@feddit-core/core/blocks/actions';
import type { Uuid } from '@feddit-core/schema/ids';
import { refuse } from '../problem.ts';

/** The id of the instance this server holds for `host` (GET /instances names instances by host); one it does not hold is not found. */
export async function instanceIdOf(host: string): Promise<Uuid> {
  const found = await resolveBlockTarget('instance', host);
  if (!found.ok || found.target.kind !== 'instance') return refuse('target.not_found');
  return found.target.instanceId;
}

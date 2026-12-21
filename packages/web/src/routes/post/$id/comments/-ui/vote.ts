import type { Uuid } from '@feddit-core/schema/ids';
import type { Vote } from '@feddit-core/ui/components/vote-control';
import { castVoteFn } from '../../../-vote.ts';

/** A comment's vote, in its thread and in a profile's list. A refusal throws, which puts the arrows and the score back. */
export async function voteOnComment(id: Uuid, value: Vote) {
  const result = await castVoteFn({ data: { target: { kind: 'comment', id }, value } });
  if (!result.ok) throw new Error(result.reason);
}

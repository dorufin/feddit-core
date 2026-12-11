import { localHandles } from '@feddit-core/core/identity/handles';
import type { ActorLabel } from '@feddit-core/core/modlog/describe';
import type { CommunityRef, PersonRef } from '@feddit-core/schema/api/refs';
import { IsoDate } from '@feddit-core/schema/ids';
import type { ActorRef } from '@feddit-core/schema/views';
import { refuse } from '../problem.ts';

// Helpers of the moderation operations (mod-*.ts).

/** Core's ModInput from an action's body. A blank reason goes as null: core refuses it where one is needed (reason.required). */
export const modInput = (body: { reason?: string; public?: boolean }) => ({
  reason: body.reason?.trim() || null,
  ...(body.public !== undefined && { public: body.public }),
});

/** The least time a ban may run, so it cannot have ended by the time core writes it. */
const shortestBan = 60_000;

/**
 * A ban's end as core takes it, or a 422 on body.expiresAt for a time that is not one (a day
 * the month lacks would roll over into the next) or is not ahead.
 */
export function banEnd(expiresAt: string | null | undefined): string | null {
  if (expiresAt === undefined || expiresAt === null) return null;
  const at = Date.parse(expiresAt);
  const real = IsoDate.allows(expiresAt) && !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === expiresAt.slice(0, 10);
  if (!real || at < Date.now() + shortestBan)
    refuse('form.invalid', { errors: [{ path: 'body.expiresAt', message: 'must be a time at least a minute from now' }] });
  return expiresAt;
}

/** Turns core's actor refs and modlog labels into the API's, whose handles always carry the host. */
export async function refMaker() {
  const { host } = await localHandles();
  const handleOf = (ref: { handle: string; local: boolean }) => (ref.local ? `${ref.handle}@${host}` : ref.handle);
  return {
    person: (ref: ActorRef): PersonRef => ({
      id: ref.id,
      handle: handleOf(ref),
      ...(ref.displayName && { displayName: ref.displayName }),
      local: ref.local,
    }),
    community: (ref: ActorRef): CommunityRef => ({
      id: ref.id,
      handle: handleOf(ref),
      title: ref.displayName ?? ref.name,
      local: ref.local,
    }),
    /** Null when the label has no usable handle (an address that never parsed). */
    named: (label: ActorLabel | null) => {
      if (!label) return null;
      const handle = handleOf(label);
      return /^[^@\s]+@[^@\s]+$/.test(handle) ? { id: label.id, handle, local: label.local } : null;
    },
  };
}

import { listLocalCommunities } from '@feddit-core/core/communities/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import { registrationOverview } from '@feddit-core/core/registration/settings';
import { createServerFn } from '@tanstack/react-start';
import { exampleAddress, membersCanCreateCommunities, signUpState, thirdReason } from './state.ts';

/**
 * The welcome's data for a signed-out visitor on the home page (the route asks only when the root loader found
 * no session): whether sign-up is open and, while it is paused, a real local community's address for the
 * fediverse line. Signed-out `/` is the busiest page, so the communities are read only when that line needs one.
 */
export const loadWelcome = createServerFn({ method: 'GET' }).handler(async () => {
  const signUp = signUpState(await registrationOverview());
  const example =
    signUp === 'paused'
      ? await Promise.all([listLocalCommunities(), localHandles()]).then(([communities, { host }]) => exampleAddress(communities, host))
      : null;
  return { signUp, example, third: thirdReason(membersCanCreateCommunities) };
});

export type WelcomeData = Awaited<ReturnType<typeof loadWelcome>>;

import { listLocalCommunities } from '@feddit-core/core/communities/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import { registrationOverview } from '@feddit-core/core/registration/settings';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader, setResponseHeader } from '@tanstack/react-start/server';
import { PRIVATE_NO_STORE } from '../../../server/auth.ts';
import { exampleAddress, membersCanCreateCommunities, signUpState, thirdReason, welcomeHidden } from './state.ts';

/**
 * The welcome's data for a signed-out visitor on the home page (the route asks only when the root loader found
 * no session): null once this browser hid it, else whether sign-up is open and, while it is paused, a real local
 * community's address for the fediverse line. Cheapest first, since signed-out `/` is the busiest page: the
 * cookie, then the registration settings, then the communities only when the paused line needs one.
 */
export const loadWelcome = createServerFn({ method: 'GET' }).handler(async () => {
  // It reads this browser's cookie: never from a shared cache.
  setResponseHeader('cache-control', PRIVATE_NO_STORE);
  if (welcomeHidden(getRequestHeader('cookie'))) return null;
  const signUp = signUpState(await registrationOverview());
  const example =
    signUp === 'paused'
      ? await Promise.all([listLocalCommunities(), localHandles()]).then(([communities, { host }]) => exampleAddress(communities, host))
      : null;
  return { signUp, example, third: thirdReason(membersCanCreateCommunities) };
});

export type WelcomeData = NonNullable<Awaited<ReturnType<typeof loadWelcome>>>;

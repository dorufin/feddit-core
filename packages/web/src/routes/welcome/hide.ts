import { auth } from '@feddit-core/core/identity/auth';
import { createFileRoute } from '@tanstack/react-router';
import { forbidden, respond, sameOrigin } from '../../server/auth.ts';
import { hideWelcomeCookie } from '../index/-welcome/state.ts';

// POST /welcome/hide from the home page's welcome (its × is this form): sets the hide cookie and sends the
// visitor back to `/`, which the server then draws without the welcome. A full page load with scripts on or off.
export const Route = createFileRoute('/welcome/hide')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        // Secure whenever better-auth's own cookies are (an https origin); the proxy in front may hand us plain http.
        const { authCookies } = await (await auth()).$context;
        return respond(request, { redirect: '/', cookies: [hideWelcomeCookie(authCookies.sessionToken.attributes.secure === true)] });
      },
    },
  },
});

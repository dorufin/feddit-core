import { editable, type Fetch } from './fetch.ts';

/**
 * The security baseline on every HTML response (src/server.ts). Lanes extend it here. A route
 * that sets one of these headers itself keeps its own value.
 *
 * Framing is refused for real: browsers ignore frame-ancestors in a report-only policy, so
 * it is enforced on its own, with X-Frame-Options for browsers that predate it. The fuller
 * policy stays report-only until the pages' script, style and media sources are known; it is
 * about the app's own pages, so a response with a policy of its own (a custom page's sealed
 * document, server/custom-page.ts) goes without it.
 */
export const securityHeaders = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "frame-ancestors 'none'",
  'x-frame-options': 'DENY',
  'content-security-policy-report-only': reportOnlyPolicy(),
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

/**
 * The report-only policy, with `extra` hosts allowed beside the page's own origin: the sign-up page sets it
 * with its bot check provider's hosts while a check is on (routes/auth/sign-up.tsx), and only there.
 */
export function reportOnlyPolicy(extra?: {
  script: readonly string[];
  frame: readonly string[];
  style: readonly string[];
  connect: readonly string[];
}): string {
  const base = "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'";
  if (!extra) return base;
  const directives = Object.entries({
    'script-src': extra.script,
    'frame-src': extra.frame,
    'style-src': extra.style,
    'connect-src': extra.connect,
  });
  return [base, ...directives.filter(([, hosts]) => hosts.length > 0).map(([name, hosts]) => `${name} 'self' ${hosts.join(' ')}`)].join(
    '; ',
  );
}

export function withSecurityHeaders<O>(next: Fetch<O>) {
  return async (request: Request, opts?: O): Promise<Response> => {
    const response = await next(request, opts);
    if (!response.headers.get('content-type')?.startsWith('text/html')) return response;
    const secured = editable(response);
    const ownPolicy = response.headers.has('content-security-policy');
    for (const [name, value] of Object.entries(securityHeaders)) {
      if (ownPolicy && name === 'content-security-policy-report-only') continue;
      if (!secured.headers.has(name)) secured.headers.set(name, value);
    }
    return secured;
  };
}

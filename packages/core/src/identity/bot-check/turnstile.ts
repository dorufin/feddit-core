import { type } from 'arktype';
import { askProvider, CLIENT_ONLOAD, failed, refusedBy, SIGN_UP_ACTION, unreachable, type BotCheckProvider } from './provider.ts';

// Cloudflare Turnstile, shown only when Cloudflare wants an interaction (appearance: interaction-only).
// Siteverify gets the visitor's address and an idempotency key; a pass must name this instance's
// hostname and the sign-up action. Cloudflare's published test secrets are answered here as
// Cloudflare documents them (they accept only the dummy token and name example.com with no action),
// without a call, so tests and a staging site with test keys never reach Cloudflare.

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const HOST = 'https://challenges.cloudflare.com';

/** The token Turnstile's test site keys produce, the only one its test secrets accept. */
export const TURNSTILE_TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
/** Cloudflare's test secrets and what each answers to the dummy token. */
const TEST_SECRETS: Record<string, 'pass' | 'fail' | 'spent'> = {
  '1x0000000000000000000000000000000AA': 'pass',
  '2x0000000000000000000000000000000AA': 'fail',
  '3x0000000000000000000000000000000AA': 'spent',
};

const Answer = type({ success: 'boolean', 'hostname?': 'string', 'action?': 'string', 'error-codes?': 'string[]' });

export const turnstile: BotCheckProvider = {
  name: 'Cloudflare Turnstile',
  keysUrl: 'https://dash.cloudflare.com/?to=/:account/turnstile',
  privacyUrl: 'https://www.cloudflare.com/turnstile-privacy-policy/',
  fields: [
    { name: 'siteKey', kind: 'text', pattern: /^[A-Za-z0-9_-]{1,100}$/, env: 'CAPTCHA_SITE_KEY' },
    { name: 'secret', kind: 'secret', pattern: /^[\x21-\x7e]{1,200}$/, env: 'CAPTCHA_SECRET_KEY' },
  ],
  required: () => ['siteKey', 'secret'],
  shown: () => ['siteKey', 'secret'],
  client: (values) => ({
    mode: 'turnstile',
    siteKey: values.siteKey ?? '',
    script: `${HOST}/turnstile/v0/api.js?render=explicit&onload=${CLIENT_ONLOAD}`,
    enterprise: false,
    action: SIGN_UP_ACTION,
    notice: null,
  }),
  csp: { script: [HOST], frame: [HOST], style: [], connect: [HOST] },
  async verify({ token, ip, hostname, action }, values) {
    const secret = values.secret ?? '';
    const test = TEST_SECRETS[secret];
    if (test) {
      if (token !== TURNSTILE_TEST_TOKEN) return failed('test secret: not the dummy token');
      return test === 'pass' ? { ok: true } : failed(`test secret: ${test}`);
    }
    const body = new URLSearchParams({ secret, response: token, idempotency_key: crypto.randomUUID() });
    if (ip) body.set('remoteip', ip);
    const asked = await askProvider(SITEVERIFY, body);
    if (!('json' in asked)) return asked;
    const answer = Answer(asked.json);
    if (answer instanceof type.errors) return unreachable('malformed answer');
    if (!answer.success) return refusedBy(answer['error-codes']);
    if (answer.hostname !== hostname) return failed('another hostname');
    if (answer.action !== action) return failed('another action');
    return { ok: true };
  },
};

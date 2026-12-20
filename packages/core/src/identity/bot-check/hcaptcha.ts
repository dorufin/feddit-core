import { type } from 'arktype';
import { askProvider, CLIENT_ONLOAD, failed, refusedBy, SIGN_UP_ACTION, unreachable, type BotCheckProvider } from './provider.ts';

// hCaptcha, invisible: executed on Continue, its challenge opening over the page only when hCaptcha
// is unsure; the page shows hCaptcha's required line under the form. Siteverify takes a form body
// only, with the site key, so a token solved on another site key is refused. hCaptcha says its
// hostname comes from the browser and must not be trusted, so it is not checked. Its published test
// secret is answered here as hCaptcha documents it (only its fixed test tokens pass), without a call.

const SITEVERIFY = 'https://api.hcaptcha.com/siteverify';

const TEST_SECRET = '0x0000000000000000000000000000000000000000';
/** The fixed tokens hCaptcha's test site keys produce, which its test secret accepts. */
export const HCAPTCHA_TEST_TOKENS = [
  '10000000-aaaa-bbbb-cccc-000000000001',
  '20000000-aaaa-bbbb-cccc-000000000002',
  '30000000-aaaa-bbbb-cccc-000000000003',
];

const Answer = type({ success: 'boolean', 'error-codes?': 'string[]' });
const HOSTS = ['https://hcaptcha.com', 'https://*.hcaptcha.com'];

export const hcaptcha: BotCheckProvider = {
  name: 'hCaptcha',
  keysUrl: 'https://dashboard.hcaptcha.com/sites',
  privacyUrl: 'https://www.hcaptcha.com/privacy',
  fields: [
    { name: 'siteKey', kind: 'text', pattern: /^[A-Za-z0-9_-]{1,100}$/, env: 'CAPTCHA_SITE_KEY' },
    { name: 'secret', kind: 'secret', pattern: /^[\x21-\x7e]{1,200}$/, env: 'CAPTCHA_SECRET_KEY' },
  ],
  required: () => ['siteKey', 'secret'],
  shown: () => ['siteKey', 'secret'],
  client: (values) => ({
    mode: 'hcaptcha',
    siteKey: values.siteKey ?? '',
    // recaptchacompat=off: no grecaptcha hook on the page.
    script: `https://js.hcaptcha.com/1/api.js?render=explicit&recaptchacompat=off&onload=${CLIENT_ONLOAD}`,
    enterprise: false,
    action: SIGN_UP_ACTION,
    notice: 'hcaptcha',
  }),
  csp: { script: HOSTS, frame: HOSTS, style: HOSTS, connect: HOSTS },
  async verify({ token, ip }, values) {
    const secret = values.secret ?? '';
    if (secret === TEST_SECRET) return HCAPTCHA_TEST_TOKENS.includes(token) ? { ok: true } : failed('test secret: not a test token');
    const body = new URLSearchParams({ secret, response: token, sitekey: values.siteKey ?? '' });
    if (ip) body.set('remoteip', ip);
    const asked = await askProvider(SITEVERIFY, body);
    if (!('json' in asked)) return asked;
    const answer = Answer(asked.json);
    if (answer instanceof type.errors) return unreachable('malformed answer');
    return answer.success ? { ok: true } : refusedBy(answer['error-codes']);
  },
};

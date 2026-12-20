import { type } from 'arktype';
import {
  askProvider,
  CLIENT_ONLOAD,
  failed,
  refusedBy,
  SIGN_UP_ACTION,
  unreachable,
  valueOf,
  type BotCheckProvider,
  type Values,
  type Verdict,
} from './provider.ts';

// Google reCAPTCHA, by either of two routes the admin picks:
// - siteverify (site key and legacy secret): Google's legacy route. Past the free 10,000 checks a
//   month without billing it answers every token as a pass (a fixed 0.9); an answer that says it is
//   over quota is refused as unreachable (fail closed, and logged), and the admin page warns.
// - assessment (site key, Google Cloud project ID and API key): CreateAssessment, which refuses over
//   quota (a 429), so it fails closed.
// And either version: v3, a score from `execute` with the sign-up action, refused under the admin's
// threshold (0.5 unless set); or v2, the "I'm not a robot" checkbox, which has no score or action.
// A pass must name this instance's hostname. Google's published v2 test secret passes every token,
// answered here without a call.

const SITEVERIFY = 'https://www.google.com/recaptcha/api/siteverify';
const ASSESSMENT = 'https://recaptchaenterprise.googleapis.com/v1/projects';
const TEST_SECRET = '6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe';
const DEFAULT_THRESHOLD = '0.5';

const Siteverify = type({
  success: 'boolean',
  'score?': 'number',
  'action?': 'string',
  'hostname?': 'string',
  'error-codes?': 'string[]',
});
const Assessment = type({
  tokenProperties: { valid: 'boolean', 'invalidReason?': 'string', 'hostname?': 'string', 'action?': 'string' },
  'riskAnalysis?': { 'score?': 'number' },
});

/** The score rules for v3 (v2 has neither a score nor an action); null when they pass. */
function scoreRefusal(values: Values, action: string, got: { action?: string | undefined; score?: number | undefined }): Verdict | null {
  if (valueOf(recaptcha, values, 'version') !== 'v3') return null;
  if (got.action !== action) return failed('another action');
  const threshold = Number(valueOf(recaptcha, values, 'threshold'));
  return got.score !== undefined && got.score >= threshold ? null : failed(`score ${got.score ?? 'missing'} under ${threshold}`);
}

export const recaptcha: BotCheckProvider = {
  name: 'Google reCAPTCHA',
  keysUrl: 'https://www.google.com/recaptcha/admin/create',
  privacyUrl: 'https://policies.google.com/privacy',
  fields: [
    { name: 'route', kind: 'choice', choices: ['siteverify', 'assessment'], initial: 'siteverify', env: 'CAPTCHA_RECAPTCHA_ROUTE' },
    { name: 'version', kind: 'choice', choices: ['v3', 'v2'], initial: 'v3', env: 'CAPTCHA_RECAPTCHA_VERSION' },
    { name: 'threshold', kind: 'number', initial: DEFAULT_THRESHOLD, env: 'CAPTCHA_SCORE_THRESHOLD' },
    { name: 'siteKey', kind: 'text', pattern: /^[A-Za-z0-9_-]{1,100}$/, env: 'CAPTCHA_SITE_KEY' },
    { name: 'secret', kind: 'secret', pattern: /^[\x21-\x7e]{1,200}$/, env: 'CAPTCHA_SECRET_KEY' },
    { name: 'projectId', kind: 'text', pattern: /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/, env: 'CAPTCHA_PROJECT_ID' },
    { name: 'apiKey', kind: 'secret', pattern: /^[\x21-\x7e]{1,200}$/, env: 'CAPTCHA_API_KEY' },
  ],
  required: (values) => (valueOf(recaptcha, values, 'route') === 'assessment' ? ['siteKey', 'projectId', 'apiKey'] : ['siteKey', 'secret']),
  shown: (values) => [
    'route',
    'version',
    ...(valueOf(recaptcha, values, 'version') === 'v3' ? ['threshold'] : []),
    ...recaptcha.required(values),
  ],
  client(values) {
    const enterprise = valueOf(recaptcha, values, 'route') === 'assessment';
    const v3 = valueOf(recaptcha, values, 'version') === 'v3';
    const siteKey = values.siteKey ?? '';
    // A score key loads with render=<site key>; a checkbox key renders explicitly.
    const render = v3 ? encodeURIComponent(siteKey) : 'explicit';
    return {
      mode: v3 ? 'recaptcha-v3' : 'recaptcha-v2',
      siteKey,
      script: `https://www.google.com/recaptcha/${enterprise ? 'enterprise' : 'api'}.js?render=${render}&onload=${CLIENT_ONLOAD}`,
      enterprise,
      action: SIGN_UP_ACTION,
      // The v3 badge is hidden, which Google allows when the page says this; v2's checkbox carries its own.
      notice: v3 ? 'recaptcha' : null,
    };
  },
  csp: {
    script: ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'],
    frame: ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'],
    style: [],
    connect: ['https://www.google.com/recaptcha/'],
  },
  async verify({ token, ip, userAgent, hostname, action }, values) {
    if (valueOf(recaptcha, values, 'route') === 'assessment') {
      const projectId = encodeURIComponent(values.projectId ?? '');
      const url = `${ASSESSMENT}/${projectId}/assessments?key=${encodeURIComponent(values.apiKey ?? '')}`;
      const event = {
        token,
        siteKey: values.siteKey ?? '',
        expectedAction: action,
        userIpAddress: ip ?? undefined,
        userAgent: userAgent ?? undefined,
      };
      const asked = await askProvider(url, { event });
      if (!('json' in asked)) return asked;
      const answer = Assessment(asked.json);
      if (answer instanceof type.errors) return unreachable('malformed answer');
      const { tokenProperties: properties } = answer;
      if (!properties.valid) return failed(`invalid (${properties.invalidReason ?? 'no reason'})`);
      if (properties.hostname !== hostname) return failed('another hostname');
      return scoreRefusal(values, action, { action: properties.action, score: answer.riskAnalysis?.score }) ?? { ok: true };
    }
    const secret = values.secret ?? '';
    if (secret === TEST_SECRET) return token ? { ok: true } : failed('test secret: no token');
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set('remoteip', ip);
    const asked = await askProvider(SITEVERIFY, body);
    if (!('json' in asked)) return asked;
    const answer = Siteverify(asked.json);
    if (answer instanceof type.errors) return unreachable('malformed answer');
    if (!answer.success) return refusedBy(answer['error-codes']);
    if (answer.hostname !== hostname) return failed('another hostname');
    // Over the free quota, siteverify passes every token unchecked; Google's docs do not say in which field it says so.
    if (/quota/i.test(JSON.stringify({ ...(asked.json as object), hostname: undefined })))
      return unreachable('over its free quota, so its pass checks nothing');
    return scoreRefusal(values, action, answer) ?? { ok: true };
  },
};

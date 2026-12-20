// Browser-safe: the admin's Bot check page reads the providers' fields from these modules, so
// nothing here or in a provider module touches the database, a secret store or Node's own modules.
//
// What a bot check provider declares: its admin fields, the server variables that set them, the
// script and options the sign-up page runs, its CSP hosts, and `verify`, which asks the provider
// about a token under that provider's own rules. Adding a vendor is one module implementing
// BotCheckProvider, registered in providers.ts, plus its client mode in the sign-up page
// (web routes/auth/-ui/bot-check.tsx).

/** A provider's admin values by field name: secrets in clear only inside the server's check (config.ts). */
export type Values = Readonly<Record<string, string>>;

export type Field = {
  name: string;
  /** `secret`: write-only, sealed at rest. `choice`: one of `choices`. `number`: a score from 0 to 1. */
  kind: 'text' | 'secret' | 'choice' | 'number';
  /** text and secret: what a value must match. */
  pattern?: RegExp;
  choices?: readonly string[];
  /** choice and number: the value when none is set. */
  initial?: string;
  /** The server variable that sets it. */
  env: string;
};

/** How the sign-up page runs the check (web routes/auth/-ui/bot-check.tsx has one client per mode). */
export type ClientMode = 'turnstile' | 'hcaptcha' | 'recaptcha-v3' | 'recaptcha-v2';

/** What the sign-up page needs to run the check: never a secret. */
export type BotCheckClient = {
  mode: ClientMode;
  siteKey: string;
  /** The provider's script, with `onload=` naming CLIENT_ONLOAD. */
  script: string;
  /** reCAPTCHA through Google Cloud's assessment: its enterprise script and `grecaptcha.enterprise`. */
  enterprise: boolean;
  action: string;
  /** The line the provider asks for under the form when its widget stays hidden. */
  notice: 'hcaptcha' | 'recaptcha' | null;
};

/** The hosts the sign-up page's CSP must allow, per directive. */
export type CspSources = { script: readonly string[]; frame: readonly string[]; style: readonly string[]; connect: readonly string[] };

export type VerifyRequest = {
  token: string;
  ip: string | null;
  userAgent: string | null;
  /** The instance's hostname: the token must have been made on it. */
  hostname: string;
  action: string;
};

/**
 * A provider's answer. `failed`: it refused the token. `unreachable`: no usable answer (network error, timeout,
 * non-2xx, malformed body, its own internal error, or keys it rejects), so sign-up is refused for now (fail
 * closed). `detail` is for the log, never the page.
 */
export type Verdict = { ok: true } | { ok: false; reason: 'failed' | 'unreachable'; detail: string };

export type BotCheckProvider = {
  name: string;
  /** Where the provider issues keys, for the admin page. */
  keysUrl: string;
  /** The provider's privacy page. */
  privacyUrl: string;
  fields: readonly Field[];
  /** The fields that must hold a value for the check to run, given the choices among `values`. */
  required(values: Values): readonly string[];
  /** The fields the admin form shows, given the choices among `values`. */
  shown(values: Values): readonly string[];
  client(values: Values): BotCheckClient;
  csp: CspSources;
  verify(request: VerifyRequest, values: Values): Promise<Verdict>;
};

/** The sign-up form field that carries the provider's token, whichever provider made it. */
export const TOKEN_FIELD = 'bot-check-token';
/** The action every sign-up token is made for, checked where the provider returns it. */
export const SIGN_UP_ACTION = 'signup';
/** The global function each provider's script calls once loaded (its `onload=` parameter). */
export const CLIENT_ONLOAD = 'fedditCoreBotCheckLoaded';
/** How long a provider may take to answer before the check counts it unreachable. */
export const VERIFY_TIMEOUT_MS = 5_000;

/** A field's value, or its initial one. */
export const valueOf = (provider: BotCheckProvider, values: Values, name: string): string =>
  values[name] || provider.fields.find((field) => field.name === name)?.initial || '';

declare global {
  // On globalThis like the mail transport: the web build carries two copies of these modules.
  var fedditCoreBotCheckFetch: typeof fetch | undefined;
}

/** Replaces the fetch every provider call uses (tests: a stub, so no test reaches a provider); undefined restores it. */
export function setBotCheckFetch(stub: typeof fetch | undefined): void {
  globalThis.fedditCoreBotCheckFetch = stub;
}

export const unreachable = (detail: string): Verdict => ({ ok: false, reason: 'unreachable', detail });
export const failed = (detail: string): Verdict => ({ ok: false, reason: 'failed', detail });

/**
 * POSTs to a provider and reads its JSON answer, within VERIFY_TIMEOUT_MS. A network error, a timeout, a
 * non-2xx status (a 429 over quota, a 5xx) or a body that is not JSON is an unreachable verdict.
 */
export async function askProvider(url: string, body: URLSearchParams | object): Promise<{ json: unknown } | Verdict> {
  const form = body instanceof URLSearchParams;
  let response: Response;
  try {
    response = await (globalThis.fedditCoreBotCheckFetch ?? fetch)(url, {
      method: 'POST',
      headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
      body: form ? body.toString() : JSON.stringify(body),
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
      redirect: 'error',
    });
  } catch (error) {
    // The name only (TimeoutError, TypeError): a message could quote the request, and with it a key.
    return unreachable(error instanceof Error ? error.name : 'error');
  }
  if (!response.ok) return unreachable(`http ${response.status}`);
  try {
    return { json: await response.json() };
  } catch {
    return unreachable('answer is not JSON');
  }
}

/** The error codes that mean the provider would not even look at the token (the site's keys or the request): unreachable, for the log. */
const SITE_ERRORS = new Set([
  'missing-input-secret',
  'invalid-input-secret',
  'bad-request',
  'internal-error',
  'sitekey-secret-mismatch',
  'not-using-dummy-passcode',
  'invalid-keys',
]);

/** A refusal by its error codes: one about the site's own keys or the provider is unreachable, any other a failed token. */
export function refusedBy(codes: readonly string[] | undefined): Verdict {
  const list = codes ?? [];
  const detail = `refused (${list.join(',') || 'no code'})`;
  return list.some((code) => SITE_ERRORS.has(code)) ? unreachable(detail) : failed(detail);
}

import { TOKEN_FIELD, type BotCheckClient, type CLIENT_ONLOAD, type ClientMode } from '@feddit-core/core/identity/bot-check/provider';
import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { useCallback, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import type { FormError } from './errors.ts';
import { rich } from './form.tsx';

// The sign-up page's bot check, in the browser (core identity/bot-check/): the provider's script,
// loaded only here and only while a check is on, then its widget in the form, asked for a token when
// Continue is pressed (AuthForm's beforeSend) and reset after every answer that is not a redirect,
// since a token is good once. Each provider runs in its "only when unsure" form: Turnstile renders
// at once and shows itself only when Cloudflare wants an interaction; hCaptcha is invisible and
// executed on Continue, its challenge opening over the page only when it is unsure; reCAPTCHA v3
// scores with `execute` and shows nothing; reCAPTCHA v2 is its checkbox, always shown, and Continue
// before it is ticked asks for the tick. Back to the page out of the browser's cache resets it too.

/** What this page calls on each provider's global. */
type TurnstileApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};
type HCaptchaApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  execute(id: string, options: { async: true }): Promise<{ response: string }>;
  reset(id: string): void;
  remove(id: string): void;
};
type GrecaptchaApi = {
  ready(callback: () => void): void;
  execute(siteKey: string, options: { action: string }): Promise<string>;
  render(container: HTMLElement, options: Record<string, unknown>): number;
  reset(id: number): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
    hcaptcha?: HCaptchaApi;
    grecaptcha?: GrecaptchaApi & { enterprise?: GrecaptchaApi };
    /** Named by every provider script's `onload=` (core CLIENT_ONLOAD). */
    fedditCoreBotCheckLoaded?: () => void;
  }
}
// Fails to compile if core's name for the onload function changes.
const onloadName: typeof CLIENT_ONLOAD = 'fedditCoreBotCheckLoaded';

type Widget = { token(): Promise<string>; reset(): void; remove(): void };

/** One script per page load, whichever check asks for it again (a return to the page, a remount). */
let loaded: { src: string; ready: Promise<void> } | null = null;

function loadScript(src: string): Promise<void> {
  if (loaded?.src === src) return loaded.ready;
  const ready = new Promise<void>((resolve, reject) => {
    window[onloadName] = () => resolve();
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onerror = () => {
      loaded = null;
      reject(new Error('the bot check script did not load'));
    };
    document.head.append(script);
  });
  loaded = { src, ready };
  return ready;
}

/** A token a callback will deliver; replaced when the widget resets or the token expires. */
function awaitedToken() {
  let resolve: (token: string) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<string>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  // Nobody may be waiting when it fails.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

const missing = (name: string) => new Error(`${name} is not on the page`);

/** reCAPTCHA v2's box is not ticked yet: the form says so rather than wait. */
class NotTicked extends Error {}

function startTurnstile(check: BotCheckClient, container: HTMLElement): Widget {
  const api = window.turnstile;
  if (!api) throw missing('turnstile');
  let next = awaitedToken();
  const id = api.render(container, {
    sitekey: check.siteKey,
    action: check.action,
    appearance: 'interaction-only',
    // The token goes in TOKEN_FIELD, added by beforeSend: no field of Turnstile's own.
    'response-field': false,
    callback: (token: string) => next.resolve(token),
    // A failed run fails the press waiting for it; Turnstile retries on its own, for the next press.
    'error-callback': () => {
      next.reject(new Error('turnstile error'));
      next = awaitedToken();
    },
    'expired-callback': () => {
      next = awaitedToken();
    },
    // A browser Turnstile does not support: the press fails rather than waiting for a token that never comes.
    'unsupported-callback': () => next.reject(new Error('turnstile unsupported')),
  });
  return {
    token: () => next.promise,
    reset: () => {
      next = awaitedToken();
      api.reset(id);
    },
    remove: () => api.remove(id),
  };
}

function startHCaptcha(check: BotCheckClient, container: HTMLElement): Widget {
  const api = window.hcaptcha;
  if (!api) throw missing('hcaptcha');
  const id = api.render(container, { sitekey: check.siteKey, size: 'invisible' });
  return {
    token: async () => (await api.execute(id, { async: true })).response,
    reset: () => api.reset(id),
    remove: () => api.remove(id),
  };
}

function startRecaptcha(check: BotCheckClient, container: HTMLElement): Widget {
  const api = check.enterprise ? window.grecaptcha?.enterprise : window.grecaptcha;
  if (!api) throw missing('grecaptcha');
  if (check.mode === 'recaptcha-v3')
    return {
      token: () =>
        new Promise((resolve, reject) => api.ready(() => void api.execute(check.siteKey, { action: check.action }).then(resolve, reject))),
      reset: () => undefined,
      remove: () => undefined,
    };
  // The token from the last tick; none until the box is ticked, and none again once it expires or resets.
  let ticked: string | null = null;
  const id = api.render(container, {
    sitekey: check.siteKey,
    callback: (token: string) => {
      ticked = token;
    },
    'expired-callback': () => {
      ticked = null;
    },
  });
  return {
    token: () => (ticked === null ? Promise.reject(new NotTicked()) : Promise.resolve(ticked)),
    reset: () => {
      ticked = null;
      api.reset(id);
    },
    remove: () => undefined,
  };
}

const start: Record<ClientMode, (check: BotCheckClient, container: HTMLElement) => Widget> = {
  turnstile: startTurnstile,
  hcaptcha: startHCaptcha,
  'recaptcha-v3': startRecaptcha,
  'recaptcha-v2': startRecaptcha,
};

/**
 * The check for an AuthForm: `container` for the widget, `beforeSend` and `onRefused` for the form. With no
 * check (null) nothing loads and the form posts as it always did.
 */
export function useBotCheck(check: BotCheckClient | null) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<Promise<Widget> | null>(null);
  /** Loads the script and draws the widget; again on the next press after a failure (a blocked script, no provider global). */
  const begin = useCallback(() => {
    const element = container.current;
    if (!check || !element) return null;
    const started = loadScript(check.script).then(() => start[check.mode](check, element));
    started.catch(() => undefined);
    widget.current = started;
    return started;
  }, [check]);
  useEffect(() => {
    const started = begin();
    return () => {
      widget.current = null;
      void started?.then((running) => running.remove()).catch(() => undefined);
    };
  }, [begin]);
  // Back to this page out of the browser's cache, after a Continue that went on: its token was spent, so take a new one.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void widget.current?.then((running) => running.reset()).catch(() => undefined);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);
  const beforeSend = useCallback(async (): Promise<{ fields: Record<string, string> } | { error: FormError }> => {
    const running = widget.current;
    if (!running) return { fields: {} };
    try {
      const ready = await running.catch(() => begin() ?? Promise.reject(new Error('no widget')));
      return { fields: { [TOKEN_FIELD]: await ready.token() } };
    } catch (error) {
      return { error: error instanceof NotTicked ? 'botcheck.unticked' : 'botcheck.failed' };
    }
  }, [begin]);
  const onRefused = useCallback(() => {
    void widget.current?.then((running) => running.reset()).catch(() => undefined);
  }, []);
  return { container, beforeSend, onRefused };
}

/** Where the provider draws its widget, above Continue: empty until it decides to ask. */
export function BotCheckSlot({ container }: { container: RefObject<HTMLDivElement | null> }) {
  return <div ref={container} className="auth-bot-check" />;
}

const HCAPTCHA_PRIVACY = 'https://www.hcaptcha.com/privacy';
const HCAPTCHA_TERMS = 'https://www.hcaptcha.com/terms';

/** The line a provider asks for under the form while its widget stays hidden. */
export function BotCheckLine({ notice }: { notice: BotCheckClient['notice'] }) {
  const { t } = useTranslate();
  if (!notice) return null;
  return (
    <Text as="p" size="xs" color="muted">
      {notice === 'recaptcha'
        ? t('auth', 'botCheck.recaptcha')
        : rich(t('auth', 'botCheck.hcaptcha'), {
            privacy: <Link href={HCAPTCHA_PRIVACY}>{t('auth', 'botCheck.hcaptcha.privacy')}</Link>,
            terms: <Link href={HCAPTCHA_TERMS}>{t('auth', 'botCheck.hcaptcha.terms')}</Link>,
          })}
    </Text>
  );
}

/** Without JavaScript the check cannot run: this takes the email form's place (auth.css, `scripting: none`). */
export function BotCheckNoScript({ children }: { children: ReactNode }) {
  const { t } = useTranslate();
  return (
    <div className="auth-form auth-nojs">
      <Notice tone="warning" role="status">
        {t('auth', 'botCheck.noScript')}
      </Notice>
      {children}
    </div>
  );
}

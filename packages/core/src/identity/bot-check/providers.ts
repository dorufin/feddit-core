import { hcaptcha } from './hcaptcha.ts';
import type { BotCheckProvider } from './provider.ts';
import { recaptcha } from './recaptcha.ts';
import { turnstile } from './turnstile.ts';

// Browser-safe (provider.ts). Every bot check provider an admin can choose, in the order the admin page lists them.

export const providers = { turnstile, hcaptcha, recaptcha } satisfies Record<string, BotCheckProvider>;

export type ProviderId = keyof typeof providers;

export const providerIds = Object.keys(providers) as ProviderId[];

export const isProviderId = (value: string): value is ProviderId => Object.hasOwn(providers, value);

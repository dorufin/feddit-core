import { eq } from 'drizzle-orm';
import { closePools } from '../db/pools.ts';
import { db } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { siteSettings } from '../db/tables/site.ts';
import { writer } from '../db/write.ts';
import { changeBotCheckAs } from '../identity/bot-check/config.ts';
import { PASSWORD, seedAccount, seedTwoFactor } from './seed-a.ts';

// The bot check specs' seed, a CLI for the e2e run
// (`node packages/core/src/testing/seed-bot-check.ts e2e | turnstile | recaptcha-v2 | broken | reset`).
// Test code only. `turnstile` saves Cloudflare's published always-pass test keys, which the server
// answers itself without calling Cloudflare (identity/bot-check/turnstile.ts); `recaptcha-v2` saves
// Google's published v2 test keys, answered the same way (recaptcha.ts). `broken` turns Turnstile on
// with a secret that no longer unseals, as after the auth secret changed.

const ROW = 'bot_check.sign_up';
const ADMIN = 'adm_botcheck_admin';

/** The specs' own admin, two-factor on under a known secret on every run. */
async function seedAdmin() {
  const [existing] = await db().select({ userId: actors.userId }).from(actors).where(eq(actors.name, ADMIN));
  const userId = existing?.userId ?? (await seedAccount(ADMIN, { role: 'admin' })).userId;
  const { secret, backupCodes } = await seedTwoFactor(userId, 'feddit-core-e2e-adm-botcheck-secret1');
  return { name: ADMIN, email: `${ADMIN}@example.test`, password: PASSWORD, totpSecret: secret, backupCodes };
}

/** No bot check, as a fresh instance has it. */
const reset = () => writer().delete(siteSettings).where(eq(siteSettings.key, ROW));

/** Turns `provider` on with `values`, saved by the specs' admin as the admin page would. */
async function turnOn(provider: 'turnstile' | 'recaptcha', values: Record<string, string>) {
  await reset();
  const admin = await seedAdmin();
  const [actor] = await db().select({ id: actors.id }).from(actors).where(eq(actors.name, admin.name));
  if (!actor) throw new Error('no admin');
  const saved = await changeBotCheckAs(
    { kind: 'local', actorId: actor.id, siteRole: 'admin' },
    { kind: 'save', provider, enabled: true, values, previous: 'keep' },
  );
  if (!saved.ok) throw new Error(saved.reason);
}

if (import.meta.main) {
  try {
    const [command] = process.argv.slice(2);
    if (command === 'e2e') {
      await reset();
      console.log(JSON.stringify({ admin: await seedAdmin() }));
    } else if (command === 'turnstile') {
      await turnOn('turnstile', { siteKey: '1x00000000000000000000AA', secret: '1x0000000000000000000000000000000AA' });
      console.log('{}');
    } else if (command === 'recaptcha-v2') {
      await turnOn('recaptcha', {
        version: 'v2',
        siteKey: '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI',
        secret: '6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe',
      });
      console.log('{}');
    } else if (command === 'broken') {
      await reset();
      const value = {
        provider: 'turnstile',
        enabled: true,
        keys: { turnstile: { siteKey: '1x00000000000000000000AA', secret: 'v1.AAAA.AAAA.AAAA' } },
      };
      await writer().insert(siteSettings).values({ key: ROW, value });
      console.log('{}');
    } else if (command === 'reset') {
      await reset();
      console.log('{}');
    } else throw new Error('usage: node packages/core/src/testing/seed-bot-check.ts e2e | turnstile | recaptcha-v2 | broken | reset');
  } finally {
    await closePools();
  }
}

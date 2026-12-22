import { killSwitches } from '@feddit-core/schema/site-settings';
import { expect, test } from 'vitest';
import admin from '../../../i18n/admin.json' with { type: 'json' };

test('the admin catalogue has no empty text', () => {
  for (const language of Object.values(admin)) for (const [key, text] of Object.entries(language)) expect(text, key).not.toBe('');
});

test('every kill switch has its label, help, on, off, pause and resume copy', () => {
  for (const language of Object.values(admin) as Record<string, string>[])
    for (const key of killSwitches)
      for (const part of ['label', 'help', 'on', 'off', 'pause', 'resume'])
        expect(language[`settings.switch.${key}.${part}`], `${key} ${part}`).toBeTruthy();
});

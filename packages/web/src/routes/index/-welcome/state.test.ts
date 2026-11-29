import type { CommunityListItem } from '@feddit-core/core/communities/read';
import { describe, expect, test } from 'vitest';
import { exampleAddress, hideWelcomeCookie, signUpState, thirdReason, welcomeHidden } from './state.ts';

const community = (name: string, subscribers: number, postingRestrictedToMods = false) =>
  ({ actor: { name }, subscribers, postingRestrictedToMods }) as CommunityListItem;

describe('signUpState', () => {
  test('open while the switch is on and the accounts are under the cap', () => {
    expect(signUpState({ enabled: true, cap: 25, accounts: 24 })).toBe('open');
  });
  test('paused when the switch is off', () => {
    expect(signUpState({ enabled: false, cap: 25, accounts: 0 })).toBe('paused');
  });
  test('paused once the cap is reached, as the registration policy refuses every sign-up then', () => {
    expect(signUpState({ enabled: true, cap: 25, accounts: 25 })).toBe('paused');
    expect(signUpState({ enabled: true, cap: 25, accounts: 30 })).toBe('paused');
  });
});

describe('exampleAddress', () => {
  test('the most followed community anyone may post in, on this host', () => {
    expect(exampleAddress([community('art', 3), community('bread', 9), community('news', 40, true)], 'feddit.com')).toBe(
      'bread@feddit.com',
    );
  });
  test('the first in the listing (by name) on a tie', () => {
    expect(exampleAddress([community('art', 3), community('bread', 3)], 'feddit.com')).toBe('art@feddit.com');
  });
  test('none without an open local community', () => {
    expect(exampleAddress([], 'feddit.com')).toBeNull();
    expect(exampleAddress([community('news', 4, true)], 'feddit.com')).toBeNull();
  });
});

describe('the hide cookie', () => {
  test('one year on the whole site, Lax, Secure only on https', () => {
    expect(hideWelcomeCookie(true)).toBe('feddit_core_welcome=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
    expect(hideWelcomeCookie(false)).toBe('feddit_core_welcome=1; Path=/; Max-Age=31536000; SameSite=Lax');
  });
  test('read back from a Cookie header among others, and nothing else counts', () => {
    expect(welcomeHidden('feddit_core_prefs=x; feddit_core_welcome=1')).toBe(true);
    expect(welcomeHidden('feddit_core_welcome=0')).toBe(false);
    expect(welcomeHidden('xfeddit_core_welcome=1')).toBe(false);
    expect(welcomeHidden(null)).toBe(false);
  });
});

test('the third reason: start a community where members may, else read along', () => {
  expect(thirdReason(true)).toBe('create');
  expect(thirdReason(false)).toBe('read');
});

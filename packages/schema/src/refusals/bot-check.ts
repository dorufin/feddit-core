// Owned by lane BOTCHECK: the sign-up bot check (core identity/bot-check/).
export const refusals = {
  'botcheck.failed':
    'The bot check provider did not accept the token: missing, invalid, used, for another site or action, or under the score threshold.',
  'botcheck.unreachable':
    'The bot check provider could not be reached or gave no usable answer (timeout, network error, 5xx, over quota), or the check is on but cannot run (keys incomplete or no longer readable, server variables incomplete), so sign-up is refused for now.',
  'botcheck.required':
    'A bot check is on (or on but unable to run) and this pending sign-up did not pass it on the sign-up page (it was proven from sign in, for example).',
};

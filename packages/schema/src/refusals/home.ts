// The communities on Home and the account this site follows them with (core home/).
export const refusals = {
  'account.site': 'This is the account the site follows communities with: it has no login, only follows, and stays.',
  'site_account.missing': 'The site has no account to follow communities with yet: make it first (POST /admin/site-account).',
  'site_account.exists': 'The site already has the account it follows communities with; there is one, and its name stays.',
  'home.always': 'The community is on this site, and those are always on Home.',
  'home.not_on_home': 'The community is not on Home: put it there first.',
  'home.list_empty': 'The list has no lines.',
  'home.list_too_long': 'The list has more than 500 different addresses.',
  'home.address_invalid': 'The line does not start with a community address: !name@host, name@host or an https link.',
  'home.add_stopped': 'The line was given up: the server kept stopping before it was done with it. It can be added again.',
  'home.join_refused': "The community's server refused the site's request to follow it.",
};

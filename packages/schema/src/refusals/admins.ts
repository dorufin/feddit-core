// Making and removing site admins (the Admins tab, core admins/). The acting admin's own standing
// is refused with the admin policies' usual reasons (auth.admin_required, admin.two_factor_required).
export const refusals = {
  'admin.not_local': 'Only a person with an account on this instance can be made an admin.',
  'admin.target_two_factor_off':
    'The person has two-factor authentication off; admin pages need it, so they cannot be made an admin until it is on.',
  'admin.already': 'The person is already a site admin.',
  'admin.not_admin': 'The person is not a site admin.',
  'admin.last': 'The change would leave no usable admin (role admin with two-factor on).',
  'admin.code_invalid': "The acting admin's authenticator code is missing, wrong or already used.",
  'admin.code_locked': "The acting admin's second factor is locked after failed sign-in codes.",
};

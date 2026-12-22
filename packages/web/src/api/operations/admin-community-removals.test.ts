import { beforeEach, expect, test, vi } from 'vitest';
import { callOperation, tokenCaller } from '../testing.ts';
import { adminCaller, expectScopes, memberCaller, refusal } from './_admin-testing.ts';

const core = vi.hoisted(() => ({ removeCommunityAs: vi.fn(), restoreCommunityAs: vi.fn() }));
vi.mock('@feddit-core/core/communities/removal', () => core);

const remove = (await import('./admin-remove-community.ts')).operation;
const restore = (await import('./admin-restore-community.ts')).operation;

const id = '019a0000-0000-7000-8000-0000000000c1';
const modlogId = '019a0000-0000-7000-8000-0000000000c2';
const caller = adminCaller();

beforeEach(() => {
  core.removeCommunityAs.mockReset().mockResolvedValue({ ok: true, modlogId, unfollowed: 3 });
  core.restoreCommunityAs.mockReset().mockResolvedValue({ ok: true, modlogId });
});

test('both take admin:communities and an admin, and nobody else reaches core', async () => {
  await expectScopes([], [remove, restore], 'admin:communities');
  for (const operation of [remove, restore]) {
    expect(await callOperation(operation, { caller: memberCaller(), params: { id } })).toMatchObject(refusal('auth.admin_required', 403));
    expect(await callOperation(operation, { caller: tokenCaller(['admin:communities']), params: { id } })).toMatchObject(
      refusal('auth.admin_required', 403),
    );
  }
  expect(core.removeCommunityAs).not.toHaveBeenCalled();
  expect(core.restoreCommunityAs).not.toHaveBeenCalled();
});

test('each answers the modlog entry; the reason is optional and goes to core alone', async () => {
  expect(await callOperation(remove, { caller, params: { id }, body: { reason: 'Scams' } })).toEqual(
    expect.objectContaining({ status: 200, body: { modlogId } }),
  );
  expect(core.removeCommunityAs).toHaveBeenLastCalledWith(caller.principal, id, { reason: 'Scams' });
  expect(await callOperation(remove, { caller, params: { id } })).toMatchObject({ status: 200 });
  expect(core.removeCommunityAs).toHaveBeenLastCalledWith(caller.principal, id, { reason: null });
  expect(await callOperation(restore, { caller, params: { id } })).toMatchObject({ status: 200, body: { modlogId } });
  expect(core.restoreCommunityAs).toHaveBeenLastCalledWith(caller.principal, id);
});

test('the refusals: not found, already removed, not removed, deleted, and input that is not what it takes', async () => {
  for (const [reason, status] of [
    ['target.not_found', 404],
    ['community.deleted', 404],
    ['community.already_removed', 409],
  ] as const) {
    core.removeCommunityAs.mockResolvedValueOnce({ ok: false, reason });
    expect(await callOperation(remove, { caller, params: { id } }), reason).toMatchObject(refusal(reason, status));
  }
  core.restoreCommunityAs.mockResolvedValueOnce({ ok: false, reason: 'community.not_removed' });
  expect(await callOperation(restore, { caller, params: { id } })).toMatchObject(refusal('community.not_removed', 409));

  core.removeCommunityAs.mockClear();
  for (const body of [{ reason: 'x'.repeat(10_001) }, { reason: 'a\u0000b' }, { reason: 'x', public: false }, { reason: 1 }])
    expect(await callOperation(remove, { caller, params: { id }, body })).toMatchObject(refusal('form.invalid', 422));
  expect(await callOperation(remove, { caller, params: { id: 'news' } })).toMatchObject(refusal('form.invalid', 422));
  expect(core.removeCommunityAs).not.toHaveBeenCalled();
});

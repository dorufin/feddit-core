import { expect, test } from 'vitest';
import { QUICK_FIX_MS, shownEdit } from './edited.ts';

test('an edit shows only when it came more than three minutes after posting', () => {
  const publishedAt = '2026-11-09T12:00:00.000Z';
  const after = (ms: number) => new Date(Date.parse(publishedAt) + ms).toISOString();
  const shown = (editedAt: string | null) => shownEdit({ publishedAt, editedAt });
  expect(QUICK_FIX_MS).toBe(180_000);
  expect(shown(after(QUICK_FIX_MS + 1))).toBe(after(QUICK_FIX_MS + 1));
  for (const quick of [QUICK_FIX_MS, QUICK_FIX_MS - 1, 0, -1]) expect(shown(after(quick))).toBeNull();
  expect(shown(null)).toBeNull();
});

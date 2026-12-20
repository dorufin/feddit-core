import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { readLedgerExport } from './drill.ts';
import { CutoverError } from './errors.ts';

const dir = mkdtempSync(join(tmpdir(), 'cutover-ledger-format-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const row = {
  id: 1,
  subjectKind: 'post',
  subjectId: '0192f5a0-0000-7000-8000-000000000001',
  subjectApId: null,
  reason: 'test',
  requestedBy: null,
  details: {},
  createdAt: '2026-12-20T00:00:00.000Z',
};

const exported = (format: unknown) => {
  const path = join(dir, 'ledger.json');
  writeFileSync(path, JSON.stringify({ format, exportedAt: '2026-12-20T00:00:00.000Z', rows: [row] }), { mode: 0o600 });
  return path;
};

test('a ledger export under any name is read when its format is version 1', () => {
  for (const format of ['feddit-core.ledger/1', 'other-name.ledger/1', 'x.ledger/1']) {
    expect(readLedgerExport(exported(format))).toEqual([row]);
  }
});

test('another version or a malformed format tag is refused', () => {
  for (const format of ['x.ledger/2', 'x.ledger/10', 'X.ledger/1', '.ledger/1', 'x-.ledger/1', 'x.ledger/1 ', 'ledger', 1, null]) {
    expect(() => readLedgerExport(exported(format)), String(format)).toThrow(CutoverError);
  }
});

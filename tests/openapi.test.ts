import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// `pnpm openapi` runs in plain node, which loads no .tsx: an API operation that reaches a component, however far down its
// imports, breaks the export while the server and every other test still work.
test('the OpenAPI export runs in plain node', { timeout: 30_000 }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'feddit-core-openapi-'));
  try {
    const file = join(folder, 'openapi.json');
    execFileSync('node', ['packages/web/scripts/openapi.ts', file], { cwd: join(import.meta.dirname, '..'), stdio: 'pipe' });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ openapi: '3.1.0' });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

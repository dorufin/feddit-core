import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/** Moves what a spec has just posted an hour back, so an edit now is past the few minutes a quick fix has (ui's edited.ts). */
export const postedEarlier = (kind: 'post' | 'comment', id: string) =>
  execFileSync('node', ['packages/core/src/testing/seed-d.ts', 'earlier', kind, id], { cwd: join(import.meta.dirname, '../..') });

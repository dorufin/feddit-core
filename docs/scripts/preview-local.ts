// Builds the site under /__mocks/docs/ and copies it into DOCS_PREVIEW_DIR, the folder a local
// static server serves at that path.
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';

process.env.DOCS_BASE ??= '/__mocks/docs/';
process.env.DOCS_SITE ??= 'http://localhost:18390';
const root = join(import.meta.dirname, '..');
if (!process.env.DOCS_PREVIEW_DIR) {
  throw new Error('Set DOCS_PREVIEW_DIR to the folder named docs that the static server serves at /__mocks/docs/');
}
const target = resolve(process.env.DOCS_PREVIEW_DIR);
// The target is replaced whole: only a folder named docs, and never this package or a folder holding it.
const fromTarget = relative(target, root);
if (basename(target) !== 'docs' || !(fromTarget.startsWith('..') || isAbsolute(fromTarget))) {
  throw new Error(`DOCS_PREVIEW_DIR must be a folder named docs outside this package, not ${target}`);
}

// The CLI, not astro's build(): the programmatic build bundled the Markdown processor's native binding and failed.
execFileSync('pnpm', ['exec', 'astro', 'build'], { cwd: root, stdio: 'inherit' });
rmSync(target, { recursive: true, force: true });
cpSync(join(root, 'dist'), target, { recursive: true });
console.log(`Copied the build to ${target}`);

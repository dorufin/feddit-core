import { addressProblem } from '@feddit-core/core/custom-pages/address';
import { customPageAddressForm } from '@feddit-core/schema/custom-pages';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// No custom page may stand where the app answers: every route's first segment, read from the generated tree's text (the
// tree itself needs the app's Vite plugins), and every name in the public folder.

const web = join(import.meta.dirname, '../../..');
const paths = /interface FileRoutesByFullPath \{([\s\S]*?)\n\}/.exec(readFileSync(join(web, 'src/routeTree.gen.ts'), 'utf8'))?.[1] ?? '';
const segments = new Set([...paths.matchAll(/^ {2}'\/([^'/]+)/gm)].map(([, segment]) => segment!).filter((name) => !name.startsWith('$')));
const files = existsSync(join(web, 'public')) ? readdirSync(join(web, 'public')) : [];

test('every top-level route and public file is refused as an address', () => {
  expect(segments.size).toBeGreaterThan(20);
  for (const name of [...segments, ...files]) expect(addressProblem(name), name).not.toBeNull();
  // One an address could have is refused as the site's own, not for its form.
  for (const name of segments) if (customPageAddressForm.test(name)) expect(addressProblem(name)?.kind, name).toBe('reserved');
});

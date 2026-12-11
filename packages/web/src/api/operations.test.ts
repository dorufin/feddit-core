import { type } from 'arktype';
import { expect, test } from 'vitest';
import { apiOperations } from '../registry/api-operations.gen.ts';
import { openApiDocument } from './openapi.ts';
import { defineOperation } from './operation.ts';

test('every registered operation exports each of its validators to JSON Schema', () => {
  expect(apiOperations.length).toBeGreaterThan(0);
  for (const operation of apiOperations) {
    expect(() => operation.schemas(), `${operation.method} ${operation.path}`).not.toThrow();
  }
});

test('a validator that cannot export (a morph) makes schemas() throw, so the check above has teeth', () => {
  const morph = defineOperation({
    method: 'GET',
    path: '/morph',
    scope: 'none',
    summary: 'Morph.',
    response: type('string').pipe((value) => value.length),
    handle: async () => 1,
  });
  expect(() => morph.schemas()).toThrow();
});

test('no two operations share a method and path', () => {
  const keys = apiOperations.map((operation) => `${operation.method} ${operation.path}`);
  expect(new Set(keys).size).toBe(keys.length);
});

test('the OpenAPI document lists every operation with its scope and the bearer scheme', () => {
  const document = openApiDocument(apiOperations, { origin: 'https://feddit.test', version: '0.1.0' });
  expect(document.openapi).toBe('3.1.0');
  expect(document.servers).toEqual([{ url: 'https://feddit.test/api/v1' }]);
  expect(document.components.securitySchemes.token).toMatchObject({ type: 'http', scheme: 'bearer' });
  for (const operation of apiOperations) {
    const entry = document.paths[operation.path]?.[operation.method.toLowerCase()];
    expect(entry, operation.path).toMatchObject({ 'x-feddit-core-scope': operation.scope });
  }
  expect(document.paths['/site']?.get).toMatchObject({ security: [] });
  expect(document.paths['/token']?.get).toMatchObject({ security: [{ token: [] }] });
  expect(JSON.stringify(document)).not.toContain('"$schema"');
});

test('an operation without a scope does not compile', () => {
  // @ts-expect-error: scope is required
  const unscoped = defineOperation({ method: 'GET', path: '/x', summary: 'x', response: type({}), handle: async () => ({}) });
  expect(unscoped.scope).toBeUndefined();
});

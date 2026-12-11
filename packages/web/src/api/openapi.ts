import { Problem } from '@feddit-core/schema/api/wire';
import type { JsonSchema } from 'arktype';
import type { ApiOperation } from './operation.ts';

// The OpenAPI 3.1 document, generated from the registry (GET /api/v1/openapi.json). JSON Schema
// draft 2020-12 is OpenAPI 3.1's own dialect, so ArkType's export goes in as it is, less the
// per-schema $schema key. Each operation names its scope twice: as the bearer requirement's
// role list (3.1 allows roles for non-OAuth schemes) and as x-feddit-core-scope.

export const BASE = '/api/v1';

const bare = (schema: JsonSchema): JsonSchema => {
  const { $schema: _, ...rest } = schema;
  return rest;
};

/** The properties and required keys of an object schema (path parameters, query). */
function fields(schema: JsonSchema | undefined): { name: string; schema: JsonSchema; required: boolean }[] {
  if (!schema || !('properties' in schema) || !schema.properties) return [];
  const required = new Set('required' in schema ? schema.required : []);
  return Object.entries(schema.properties).map(([name, field]) => ({
    name,
    schema: typeof field === 'object' ? field : {},
    required: required.has(name),
  }));
}

/** 'GET' '/posts/{id}/comments' as getPostsIdComments. */
const operationId = (operation: ApiOperation) =>
  operation.method.toLowerCase() +
  operation.path
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join('');

export function openApiDocument(operations: readonly ApiOperation[], { origin, version }: { origin: string; version: string }) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const operation of operations) {
    const schemas = operation.schemas();
    const parameters = [
      ...fields(schemas.params).map((field) => ({ name: field.name, in: 'path', required: true, schema: field.schema })),
      ...fields(schemas.query).map((field) => ({ name: field.name, in: 'query', required: field.required, schema: field.schema })),
    ];
    (paths[operation.path] ??= {})[operation.method.toLowerCase()] = {
      operationId: operationId(operation),
      summary: operation.summary,
      'x-feddit-core-scope': operation.scope,
      security: operation.scope === 'none' ? [] : [{ token: operation.scope === 'any' ? [] : [operation.scope] }],
      ...(parameters.length > 0 ? { parameters } : {}),
      ...(schemas.body ? { requestBody: { required: true, content: { 'application/json': { schema: bare(schemas.body) } } } } : {}),
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: bare(schemas.response) } } },
        default: {
          description: 'A problem (RFC 9457)',
          content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } },
        },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'feddit-core API', version },
    servers: [{ url: `${origin}${BASE}` }],
    paths,
    components: {
      securitySchemes: {
        token: { type: 'http', scheme: 'bearer', description: 'An API token (pblp_...).' },
      },
      schemas: { Problem: bare(Problem.toJsonSchema()) },
    },
  };
}

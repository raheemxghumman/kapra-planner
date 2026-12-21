// Builds the Postman collection in docs/postman/ from the API's Swagger document.
//
//   npm run dev:api                      (in another terminal)
//   npm run postman:export -w api        (reads http://localhost:3000/api/docs-json)
//   node scripts/export-postman.mjs <swagger url or file> [output file]
//
// Every route is grouped by its Swagger tag (one folder per module). The base URL and the
// login token are collection variables, so no real password or key is ever saved in the file.
import { readFile, writeFile } from 'node:fs/promises';

const source = process.argv[2] ?? 'http://localhost:3000/api/docs-json';
const output = process.argv[3] ?? '../docs/postman/kapra-planner.postman_collection.json';

const swagger = source.startsWith('http')
  ? await (await fetch(source)).json()
  : JSON.parse(await readFile(source, 'utf8'));

const schemas = swagger.components?.schemas ?? {};
const resolve = (schema) => (schema?.$ref ? schemas[schema.$ref.split('/').pop()] : (schema ?? {}));

/** Readable sample values, so each request can be sent after changing only the ids. */
function sampleString(name, schema) {
  if (schema.enum) return schema.enum[0];
  if (schema.format === 'email' || /email/i.test(name)) return 'customer@example.com';
  if (/password/i.test(name)) return 'ChangeMe123';
  if (schema.format === 'uuid' || /Id$/.test(name)) return '00000000-0000-0000-0000-000000000000';
  if (schema.format === 'date-time' || schema.format === 'date') return '2027-01-15T10:00:00.000Z';
  if (schema.format === 'uri' || /url$/i.test(name)) return 'https://example.com/image.jpg';
  if (/phone/i.test(name)) return '03001234567';
  if (/city/i.test(name)) return 'Lahore';
  if (/name/i.test(name)) return 'Ayesha Khan';
  return schema.minLength > 8 ? 'Sample text for this field' : 'sample';
}

function example(schema, name = '', depth = 0) {
  schema = resolve(schema);
  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (schema.allOf) return Object.assign({}, ...schema.allOf.map((s) => example(s, name, depth)));
  if (schema.oneOf || schema.anyOf) return example((schema.oneOf ?? schema.anyOf)[0], name, depth);
  if (depth > 4) return null;
  switch (schema.type) {
    case 'object':
    case undefined: {
      if (!schema.properties) return {};
      return Object.fromEntries(
        Object.entries(schema.properties).map(([key, value]) => [
          key,
          example(value, key, depth + 1),
        ]),
      );
    }
    case 'array':
      return [example(schema.items, name, depth + 1)];
    case 'integer':
    case 'number':
      return schema.enum?.[0] ?? schema.minimum ?? 1;
    case 'boolean':
      return true;
    default:
      return sampleString(name, schema);
  }
}

/** /api/v1/tailors/{slug} -> {{baseUrl}}/tailors/:slug */
function url(path, parameters) {
  const relative = path.replace(/^\/api\/v1/, '').replace(/\{(\w+)\}/g, ':$1');
  const segments = relative.split('/').filter(Boolean);
  const query = parameters
    .filter((p) => p.in === 'query')
    .map((p) => ({
      key: p.name,
      value: String(example(p.schema ?? {}, p.name)),
      disabled: !p.required,
      description: p.description,
    }));
  const variable = parameters
    .filter((p) => p.in === 'path')
    .map((p) => ({ key: p.name, value: `<${p.name}>`, description: p.description }));
  const raw = `{{baseUrl}}${relative}${query.length ? `?${query.map((q) => `${q.key}=${q.value}`).join('&')}` : ''}`;
  return { raw, host: ['{{baseUrl}}'], path: segments, query, variable };
}

/** After a successful login, register or refresh, keep the new token for the next requests. */
const saveToken = {
  listen: 'test',
  script: {
    type: 'text/javascript',
    exec: [
      'const body = pm.response.json();',
      'if (body.accessToken) pm.collectionVariables.set("accessToken", body.accessToken);',
    ],
  },
};

/** ProfilesController_getStyleProfile_v1 -> "Get style profile" */
function nameOf(path, method, operation) {
  // Swagger summaries here are long code comments, so the method name makes a shorter title.
  const action = operation.operationId?.split('_').find((part, i) => i > 0 && !/^v\d+$/.test(part));
  if (!action) return `${method.toUpperCase()} ${path.replace(/^\/api\/v1/, '')}`;
  const words = action.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function request(path, method, operation) {
  const parameters = operation.parameters ?? [];
  const content = operation.requestBody?.content ?? {};
  const item = {
    name: nameOf(path, method, operation),
    request: {
      method: method.toUpperCase(),
      header: [],
      url: url(path, parameters),
      description: [operation.summary, operation.description].filter(Boolean).join('\n\n'),
    },
  };
  if (!operation.security) item.request.auth = { type: 'noauth' };
  if (content['application/json']) {
    item.request.header.push({ key: 'Content-Type', value: 'application/json' });
    item.request.body = {
      mode: 'raw',
      raw: JSON.stringify(example(content['application/json'].schema), null, 2),
      options: { raw: { language: 'json' } },
    };
  } else if (content['multipart/form-data']) {
    const schema = resolve(content['multipart/form-data'].schema);
    item.request.body = {
      mode: 'formdata',
      formdata: Object.entries(schema.properties ?? {}).map(([key, value]) =>
        resolve(value).format === 'binary'
          ? { key, type: 'file', src: [] }
          : { key, type: 'text', value: String(example(value, key)) },
      ),
    };
  }
  if (/\/auth\/(login|register|refresh)$/.test(path)) item.event = [saveToken];
  return item;
}

const folders = new Map();
for (const [path, methods] of Object.entries(swagger.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    const tag = operation.tags?.[0] ?? 'other';
    if (!folders.has(tag)) folders.set(tag, []);
    folders.get(tag).push(request(path, method, operation));
  }
}

const collection = {
  info: {
    name: 'Kapra Planner API',
    description:
      'Every route of the Kapra Planner API, one folder per module. Set baseUrl, then send ' +
      '"auth / Log in": the token is saved in accessToken and used by every protected request. ' +
      'Generated by api/scripts/export-postman.mjs from the Swagger document.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{accessToken}}', type: 'string' }] },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:3000/api/v1' },
    { key: 'accessToken', value: '' },
  ],
  item: [...folders].map(([name, item]) => ({ name, item })),
};

await writeFile(output, `${JSON.stringify(collection, null, 2)}\n`);
const total = [...folders.values()].reduce((sum, items) => sum + items.length, 0);
console.log(`Wrote ${total} requests in ${folders.size} folders to ${output}`);

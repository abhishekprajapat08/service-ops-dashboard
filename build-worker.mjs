import { mkdir, readFile, writeFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const usage = await read('./usage.mjs');
const routes = await read('./routes.mjs');
const raw = JSON.parse(await read('./data/service-usage.json'));
const assets = {
  '/': { body: await read('./public/index.html'), type: 'text/html; charset=utf-8' },
  '/style.css': { body: await read('./public/style.css'), type: 'text/css; charset=utf-8' },
  '/app.js': { body: await read('./public/app.js'), type: 'text/javascript; charset=utf-8' },
};
const target = new URL('./dist/server/', import.meta.url);
await mkdir(target, { recursive: true });
await Promise.all([
  writeFile(new URL('usage.mjs', target), usage),
  writeFile(new URL('routes.mjs', target), routes),
  writeFile(new URL('index.js', target),
    "import { makeApp } from './routes.mjs';\nexport default { fetch: makeApp("
    + JSON.stringify(raw) + ', ' + JSON.stringify(assets) + ') };\n'),
]);

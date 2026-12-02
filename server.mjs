import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { makeApp } from './routes.mjs';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const app = makeApp(JSON.parse(await read('./data/service-usage.json')), {
  '/': { body: await read('./public/index.html'), type: 'text/html; charset=utf-8' },
  '/style.css': { body: await read('./public/style.css'), type: 'text/css; charset=utf-8' },
  '/app.js': { body: await read('./public/app.js'), type: 'text/javascript; charset=utf-8' },
});

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const server = createServer(async (incoming, outgoing) => {
  try {
    const url = new URL('http://localhost');
    const separator = incoming.url.indexOf('?');
    url.pathname = separator < 0 ? incoming.url : incoming.url.slice(0, separator);
    url.search = separator < 0 ? '' : incoming.url.slice(separator);
    const response = app(new Request(url, { method: incoming.method }));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end('Internal server error');
  }
});

server.listen(port, host, () => {
  console.log('Service Ops is running at http://' + host + ':' + server.address().port);
});

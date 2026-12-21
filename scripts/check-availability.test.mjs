import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { checkPage } from './check-availability.mjs';

test('availability distinguishes healthy pages, errors, redirects and transport failures', async t => {
  const server = createServer((req, res) => {
    if (req.url === '/redirect') return res.writeHead(302, { location: '/healthy' }).end();
    if (req.url === '/external') return res.writeHead(302, { location: 'https://example.com/' }).end();
    if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end();
    if (req.url === '/failure') return res.writeHead(503, { 'content-type': 'text/html' }).end('Decepticon Overview');
    if (req.url === '/error') return res.writeHead(200, { 'content-type': 'text/html' }).end('<title>Service Unavailable</title>Decepticon Overview');
    if (req.url === '/missing') return res.writeHead(200, { 'content-type': 'text/html' }).end('<title>Welcome</title>');
    if (req.url === '/reset') return req.socket.destroy();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<title>Overview - Decepticon</title>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const check = path => checkPage({ url: origin + path, markers: ['Decepticon', 'Overview'] });
  assert.equal(await check('/healthy'), null);
  assert.equal(await check('/redirect'), null);
  assert.match(await check('/external'), /redirect policy failure/);
  assert.match(await check('/loop'), /redirect failure/);
  assert.match(await check('/failure'), /HTTP 503/);
  assert.match(await check('/error'), /content failure/);
  assert.match(await check('/missing'), /content failure/);
  assert.match(await check('/reset'), /transport failure/);
});

// The Render start file (render/api.mjs) serves the same API over Node HTTP as the Supabase function.
// Runs it on the local test database (PGlite, through the same calls the `postgres` driver offers).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { DEV_PASSWORD, createBackend } from '../dev/backend.mjs';
import { makeHandler, makeServer } from '../render/api.mjs';

let backend;
let server;
let base;
before(async () => {
  backend = await createBackend({ log: () => {} });
  const rows = (x) => ({ unsafe: async (text, values) => (await x.query(text, values)).rows });
  const sql = { ...rows(backend.pg), begin: (fn) => backend.pg.transaction((tx) => fn(rows(tx))) };
  server = makeServer(makeHandler(sql, { log: () => {} }));
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await backend.close();
});

test('health check, public API and browser access', async () => {
  const health = await fetch(`${base}/healthz`);
  assert.deepEqual([health.status, await health.text()], [200, 'ok']);
  const categories = await fetch(`${base}/api/v1/categories`);
  assert.equal(categories.status, 200);
  assert.equal(categories.headers.get('access-control-allow-origin'), '*');
  assert.ok((await categories.json()).data.length >= 8);
  const preflight = await fetch(`${base}/api/v1/auth/login`, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
});

test('signs in and reads the signed-in user, like the app does', async () => {
  const login = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: 'customer_dev', password: DEV_PASSWORD }) });
  assert.equal(login.status, 200);
  const { accessToken } = (await login.json()).data;
  const me = await fetch(`${base}/api/v1/users/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  assert.deepEqual([me.status, (await me.json()).data.username], [200, 'customer_dev']);
  const unknown = await fetch(`${base}/api/v1/nowhere`);
  assert.equal(unknown.status, 404);
});

// The database connections under load, against a stand-in for Supabase's transaction pooler (fakePooler.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import postgres from 'postgres';

import { DRIVER, createPool } from '../functions/api/pool.js';
import { makeServer } from '../render/api.mjs';
import { fakePooler } from './fakePooler.mjs';

const open = (url) => () => postgres(url, { ...DRIVER, max: 10 });

/** Many requests at once: plain queries, queries with values and transactions. Returns [expected, received] pairs. */
const load = (pool, count = 60) =>
  Promise.all(
    Array.from({ length: count }, async (_, i) => {
      if (i % 5 === 4) return pool.begin(async (t) => [`select tx ${i} $1`, (await t.unsafe(`select tx ${i} $1`, ['x']))[0].answer]);
      const sql = i % 2 ? `select ${i} $1` : `select ${i}`;
      return [sql, (await pool.unsafe(sql, i % 2 ? ['x'] : []))[0].answer];
    })
  );

test('a query never goes out on a connection that still waits for an answer', { timeout: 15_000 }, async (t) => {
  const pooler = await fakePooler({ loses: true });
  const pool = createPool(open(pooler.url), { limit: 5, seconds: 5, log: () => {} });
  t.after(async () => (await pool.end(), await pooler.close()));
  for (const [expected, received] of await load(pool)) assert.equal(received, expected);
  assert.equal(pooler.state.early, 0);
});

test('a new connection asks nothing of its own: the driver would crash the server if that failed', { timeout: 15_000 }, async (t) => {
  const pooler = await fakePooler();
  const pool = createPool(open(pooler.url), { limit: 5, seconds: 5, log: () => {} });
  t.after(async () => (await pool.end(), await pooler.close()));
  await pool.unsafe('select 1', []);
  assert.deepEqual(pooler.state.queries, ['select 1']);
});

test('a failed transaction is rolled back and gives its place back', { timeout: 15_000 }, async (t) => {
  const pooler = await fakePooler();
  const pool = createPool(open(pooler.url), { limit: 1, seconds: 5, log: () => {} });
  t.after(async () => (await pool.end(), await pooler.close()));
  await assert.rejects(pool.begin(async () => { throw new Error('no stock'); }), /no stock/);
  assert.ok(pooler.state.queries.includes('rollback'));
  assert.equal((await pool.unsafe('select 1', []))[0].answer, 'select 1');
});

test('a database that stops answering gives an error, and new connections once it answers again', { timeout: 15_000 }, async (t) => {
  const pooler = await fakePooler();
  const logs = [];
  const pool = createPool(open(pooler.url), { limit: 2, seconds: 0.4, log: (text) => logs.push(text) });
  t.after(async () => (await pool.end(), await pooler.close()));
  await pool.unsafe('select 1', []);
  pooler.state.stuck = true;
  const stuck = await Promise.allSettled([pool.unsafe('select 2', []), pool.begin((x) => x.unsafe('select 3', [])), pool.unsafe('select 4', []), pool.unsafe('select 5 $1', ['x'])]);
  assert.deepEqual(stuck.map((r) => r.status), Array(4).fill('rejected'));
  assert.match(logs.join('\n'), /did not answer/);
  pooler.state.stuck = false;
  for (const [expected, received] of await load(pool, 20)) assert.equal(received, expected);
});

test('the health check reports a database that does not answer', { timeout: 15_000 }, async (t) => {
  let check = async () => {};
  const server = makeServer(async () => ({ status: 200, body: {} }), { check: () => check(), checkSeconds: 0.2 });
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => server.close());
  const health = async () => (await fetch(`http://127.0.0.1:${server.address().port}/healthz`)).status;
  assert.equal(await health(), 200);
  check = () => new Promise(() => {});
  assert.equal(await health(), 503);
  check = async () => { throw new Error('gone'); };
  assert.equal(await health(), 503);
});

// Store ids are integers 1, 2, 3 … given out by the database, and existing stores keep everything they had.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

import { HOME, start } from './helpers.mjs';

const FOLDER = new URL('../migrations/', import.meta.url);
const NUMBERS = '20261225090000_store_numbers.sql';
const run = async (pg, files) => {
  for (const f of files) {
    const sql = readFileSync(new URL(f, FOLDER), 'utf8');
    if (!sql.startsWith('-- hosted-only')) await pg.transaction((t) => t.exec(sql));
  }
};
const older = readdirSync(FOLDER).sort().filter((f) => f < NUMBERS);
const STORE = "insert into app.stores (id, name, category, address, latitude, longitude, created_at) values";

test('the migration numbers existing stores by age and moves every linked row', async () => {
  const pg = await PGlite.create({ extensions: { pg_trgm } });
  await run(pg, older);
  await pg.exec(`
    ${STORE} ('st_a_newer', 'Newer', 'Grocery', 'x', 17, 78, '2026-12-24'), ('st_test', 'Oldest', 'Grocery', 'x', 17, 78, '2026-12-23');
    insert into app.users (id, role, status, full_name, username, phone) values ('u1', 'customer', 'active', 'C', 'cust', '+919000000001'), ('a1', 'admin', 'active', 'A', 'adm', '+919000000002');
    insert into app.categories (id, slug, name) values ('c1', 'c1', 'C1');
    insert into app.products (id, category_id, name, unit_label, mrp, owner_store_id) values ('p1', 'c1', 'Own', '1 kg', 10, 'st_test'), ('p2', 'c1', 'Shared', '1 kg', 10, null);
    insert into app.store_products (id, store_id, product_id, price, stock) values ('sp1', 'st_test', 'p1', 9, 5), ('sp2', 'st_a_newer', 'p2', 9, 5);
    insert into app.carts (user_id, store_id, fulfilment) values ('u1', 'st_test', 'pickup'), ('u1', 'st_a_newer', 'pickup');
    insert into app.cart_items (user_id, store_id, store_product_id, quantity) values ('u1', 'st_test', 'sp1', 2), ('u1', 'st_a_newer', 'sp2', 1);
    insert into app.favourite_stores (user_id, store_id) values ('u1', 'st_test');
    insert into app.range_requests (id, store_id, user_id, from_metres, requested_metres) values ('r1', 'st_test', 'u1', 500, 1000);
    insert into app.admin_audit_log (admin_id, action, target_type, target_id, details) values ('a1', 'store_activate', 'store', 'st_test', '{}'), ('a1', 'application_approve', 'user', 'u1', '{"storeId":"st_test"}');`);
  await run(pg, [NUMBERS]);
  const q = async (sql) => (await pg.query(sql)).rows;

  assert.deepEqual(await q('select id, name from app.stores order by id'), [{ id: 1, name: 'Oldest' }, { id: 2, name: 'Newer' }]);
  assert.deepEqual(await q('select id, owner_store_id from app.products order by id'), [{ id: 'p1', owner_store_id: 1 }, { id: 'p2', owner_store_id: null }]);
  for (const table of ['store_products', 'carts', 'cart_items']) assert.deepEqual(await q(`select store_id from app.${table} order by 1`), [{ store_id: 1 }, { store_id: 2 }], table);
  for (const table of ['favourite_stores', 'range_requests']) assert.deepEqual(await q(`select store_id from app.${table}`), [{ store_id: 1 }], table);
  assert.deepEqual(await q('select target_id, details from app.admin_audit_log order by id'), [{ target_id: '1', details: {} }, { target_id: 'u1', details: { storeId: '1' } }]);

  // No text store id is left behind, and every link to a store is still enforced.
  assert.deepEqual(await q("select table_name from information_schema.columns where table_schema = 'app' and column_name in ('store_id', 'owner_store_id') and data_type <> 'integer'"), []);
  assert.equal((await q("select count(*)::int as n from pg_constraint where confrelid = 'app.stores'::regclass and convalidated"))[0].n, 8);
  assert.equal((await q("select count(*)::int as n from pg_constraint where conrelid = 'app.cart_items'::regclass and confrelid = 'app.carts'::regclass"))[0].n, 1);

  const add = "insert into app.stores (name, category, address, latitude, longitude) values ('Next', 'Grocery', 'x', 17, 78) returning id";
  assert.deepEqual([...(await q(add)), ...(await q(add))], [{ id: 3 }, { id: 4 }]);
  await assert.rejects(q(`${STORE} (9, 'By hand', 'Grocery', 'x', 17, 78, now())`), /GENERATED ALWAYS|non-DEFAULT/i);
  await pg.close();
});

test('in an empty project the first store is number 1', async () => {
  const pg = await PGlite.create({ extensions: { pg_trgm } });
  await run(pg, [...older, NUMBERS]);
  const { rows } = await pg.query("insert into app.stores (name, category, address, latitude, longitude) values ('First', 'Grocery', 'x', 17, 78) returning id");
  assert.equal(rows[0].id, 1);
  // The sample catalogue must not attach its products to a real store.
  await assert.rejects(pg.exec(readFileSync(new URL('../seed/catalogue.sql', import.meta.url), 'utf8')), /only for an empty project/);
  await pg.close();
});

test('an approved shop gets the next number, and the app receives it as text', async () => {
  const api = await start();
  const admin = await api.login('admin_dev');
  const pending = await api.db.q("select id from app.store_applications where id = 'app_seed_store'", []);
  assert.equal(pending.length, 1);
  const r = await api.call('POST', '/admin/applications/app_seed_store/approve', { token: admin, body: { username: 'corner_kirana' } });
  assert.equal(r.status, 200, JSON.stringify(r.error));
  assert.equal(r.data.application.storeId, '5');
  assert.deepEqual(await api.db.q('select max(id) as id from app.stores', []), [{ id: 5 }]);
  assert.equal((await api.call('GET', '/admin/stores/5', { token: admin })).data.id, '5');
  for (const id of ['st_dev1', '0', '-1', '1.5', '99', '99999999999999999999', '1%20or%201=1']) assert.equal((await api.call('GET', `/stores/${id}`, { query: HOME })).status, 404, id);
  await api.close();
});

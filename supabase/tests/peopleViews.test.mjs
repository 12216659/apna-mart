// The customers, shopkeepers and admins views: each lists only its own people, stays current, and
// leaves out passwords and lock-out details.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { placeOrder, start } from './helpers.mjs';

let api;
before(async () => {
  api = await start();
});
after(() => api.close());

const rows = (view) => api.db.q(`select * from app.${view} order by username`, []);
const SECRET = ['password_hash', 'failed_logins', 'locked_until', 'temp_password_expires_at'];

test('each view lists only its own people, without secrets', async () => {
  const [customers, shopkeepers, admins] = [await rows('customers'), await rows('shopkeepers'), await rows('admins')];
  const roles = async (ids) => (await api.db.q('select distinct role from app.users where id = any($1)', [ids])).map((r) => r.role);
  assert.deepEqual(await roles(customers.map((r) => r.id)), ['customer']);
  assert.deepEqual(await roles(shopkeepers.map((r) => r.id)), ['shopkeeper']);
  assert.deepEqual(await roles(admins.map((r) => r.id)), ['admin']);
  const [{ n }] = await api.db.q(`select count(*)::int as n from app.users where role in ('customer', 'shopkeeper', 'admin')`, []);
  assert.equal(customers.length + shopkeepers.length + admins.length, n); // nobody missing, nobody twice
  for (const list of [customers, shopkeepers, admins]) for (const key of SECRET) assert.ok(!(key in list[0]), key);
});

test('a shopkeeper is shown with their store; a customer with their orders, as they happen', async () => {
  const shop = (await rows('shopkeepers')).find((r) => r.username === 'shop_dev');
  assert.deepEqual([shop.store_id, shop.store_name], ['st_dev2', 'Fresh Mart Supermarket (dev sample)']);
  const before = (await rows('customers')).find((r) => r.username === 'customer_dev').orders;
  assert.equal((await placeOrder(api, await api.login('customer_dev'))).status, 201);
  assert.equal((await rows('customers')).find((r) => r.username === 'customer_dev').orders, before + 1);
});

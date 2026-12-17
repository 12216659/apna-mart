// What the database itself guarantees about products sold in several sizes, and who may change them.
// The behaviour seen by the app is covered by frontend/src/__tests__/productSizes.test.js (npm run test:backend).
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { HOME, start } from './helpers.mjs';

let api;
let shop;
let rice;
const RICE = { name: 'Sona Rice Gold', categoryId: 'cat_staples', description: '', sizes: [{ unitLabel: '1 kg', price: 95, stock: 25 }, { unitLabel: '5 kg', price: 450, stock: 8 }] };
before(async () => {
  api = await start();
});
beforeEach(async () => {
  await api.reset();
  shop = await api.login('shop_dev');
  const made = await api.call('POST', '/shopkeeper/products', { token: shop, body: RICE });
  assert.equal(made.status, 201, JSON.stringify(made.error));
  rice = made.data;
});
after(() => api.close());

test('the database refuses two sizes with one name, and sizes on catalogue products', async () => {
  const [one, five] = rice.sizes;
  await assert.rejects(api.db.q("update app.products set unit_label = '1 KG' where id = $1", [five.productId]), /products_variant_group_idx/);
  await assert.rejects(api.db.q("update app.products set variant_group_id = $1 where id = 'p_ghee'", [one.productId]), /products_sizes_shop_only/);
});

test('only the shop that owns the product can change its sizes, and unknown fields are not taken over', async () => {
  const patch = (token, body) => api.call('PATCH', `/shopkeeper/products/${rice.id}`, { token, body });
  const sizes = [{ id: rice.sizes[0].id, price: 1 }];
  assert.equal((await patch(null, { sizes })).status, 401);
  for (const who of ['customer_dev', 'rider_dev', 'admin_dev']) assert.equal((await patch(await api.login(who), { sizes })).status, 403, who);
  const sneaky = { ...RICE, name: 'Second Rice', sizes: RICE.sizes.map((s) => ({ ...s, name: 'x'.repeat(200), ownerStoreId: 'st_dev1', productId: 'p_ghee' })) };
  const made = (await api.call('POST', '/shopkeeper/products', { token: shop, body: sneaky })).data;
  assert.equal(made.name, 'Second Rice');
  const rows = await api.db.q('select name, owner_store_id from app.products where variant_group_id = $1', [made.productId]);
  assert.deepEqual(rows, [{ name: 'Second Rice', owner_store_id: 'st_dev2' }, { name: 'Second Rice', owner_store_id: 'st_dev2' }]);
});

test('every size keeps its own stock history; paging counts products, not sizes', async () => {
  const history = async (id) => (await api.call('GET', `/shopkeeper/products/${id}/stock-history`, { token: shop })).data.items.map((h) => [h.reason, h.balance]);
  await api.call('POST', `/shopkeeper/products/${rice.sizes[1].id}/stock`, { token: shop, body: { change: 2, reason: 'restock' } });
  assert.deepEqual(await history(rice.sizes[0].id), [['initial', 25]]);
  assert.deepEqual(await history(rice.sizes[1].id), [['restock', 10], ['initial', 8]]);
  const list = (await api.call('GET', '/stores/st_dev2/products', { query: { ...HOME, pageSize: 10 } })).data;
  assert.deepEqual([list.items.length, list.total, list.hasMore], [10, 29, true]);
});

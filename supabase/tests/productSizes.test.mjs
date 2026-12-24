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

test('the database refuses two sizes with one name, and a group on the shared catalogue', async () => {
  const [one, five] = rice.sizes;
  await assert.rejects(api.db.q("update app.products set unit_label = '1 KG' where id = $1", [five.productId]), /products_variant_group_idx/);
  await assert.rejects(api.db.q("update app.products set variant_group_id = $1 where id = 'p_ghee'", [one.productId]), /products_sizes_shop_only/);
});

test('only the shop that owns the product can change its sizes, and unknown fields are not taken over', async () => {
  const patch = (token, body) => api.call('PATCH', `/shopkeeper/products/${rice.id}`, { token, body });
  const sizes = [{ id: rice.sizes[0].id, price: 1 }];
  assert.equal((await patch(null, { sizes })).status, 401);
  for (const who of ['customer_dev', 'rider_dev', 'admin_dev']) assert.equal((await patch(await api.login(who), { sizes })).status, 403, who);
  const sneaky = { ...RICE, name: 'Second Rice', sizes: RICE.sizes.map((s) => ({ ...s, name: 'x'.repeat(200), ownerStoreId: '1', productId: 'p_ghee' })) };
  const made = (await api.call('POST', '/shopkeeper/products', { token: shop, body: sneaky })).data;
  assert.equal(made.name, 'Second Rice');
  const rows = await api.db.q('select name, owner_store_id from app.products where variant_group_id = $1', [made.productId]);
  assert.deepEqual(rows, [{ name: 'Second Rice', owner_store_id: 2 }, { name: 'Second Rice', owner_store_id: 2 }]);
});

test('two shops can add the same size to one catalogue product without seeing each other', async () => {
  const add = async (price) => {
    const [p] = (await api.call('GET', '/shopkeeper/products', { token: shop, query: { q: 'ghee' } })).data.items;
    return api.call('PATCH', `/shopkeeper/products/${p.id}`, { token: shop, body: { sizes: [{ id: p.id }, { unitLabel: '2 L', price, stock: 5 }] } });
  };
  const first = await add(900);
  assert.equal(first.status, 200, JSON.stringify(first.error));
  // The same shopkeeper now runs shop 1.
  const [{ owner_id: owner }] = await api.db.q('select owner_id from app.stores where id = 2');
  await api.db.q('update app.stores set owner_id = null where id = 2');
  await api.db.q('update app.stores set owner_id = $1 where id = 1', [owner]);
  await api.db.q("insert into app.store_products (id, store_id, product_id, price, stock) values ('sp_1_ghee_test', 1, 'p_ghee', 100, 5) on conflict do nothing");
  const second = await add(950);
  assert.equal(second.status, 200, JSON.stringify(second.error));
  assert.deepEqual(second.data.sizes.map((s) => s.price).at(-1), 950);
  assert.equal(second.data.sizes.length, 2);
  assert.equal((await api.call('PATCH', `/shopkeeper/products/${first.data.sizes[1].id}`, { token: shop, body: { price: 1 } })).status, 404);
  assert.equal((await api.db.q("select variant_group_id from app.products where id = 'p_ghee'"))[0].variant_group_id, null);

  const admin = await api.login('admin_dev');
  const detail = (await api.call('GET', '/admin/products/p_ghee', { token: admin })).data;
  assert.equal(detail.sizes.length, 3); // the catalogue's own, and one from each shop
  assert.equal(new Set(detail.sizes.map((s) => s.storeName)).size, 3);
  assert.equal((await api.call('PATCH', '/admin/products/p_ghee', { token: admin, body: { unitLabel: '2 L' } })).status, 400);
  // Removing the product in one shop leaves the catalogue and the other shop alone.
  await api.call('DELETE', `/shopkeeper/products/${second.data.id}`, { token: shop, query: { sizes: 'all' } });
  const left = await api.db.q("select store_id, unit_label from app.listings where family_id = 'p_ghee' and not is_removed and store_id in (1, 2) order by variant_position");
  assert.deepEqual(left.map((l) => l.store_id), [2, 2]);
  assert.equal((await api.db.q("select deleted_at from app.products where id = 'p_ghee'"))[0].deleted_at, null);
});

test('every size keeps its own stock history; paging counts products, not sizes', async () => {
  const history = async (id) => (await api.call('GET', `/shopkeeper/products/${id}/stock-history`, { token: shop })).data.items.map((h) => [h.reason, h.balance]);
  await api.call('POST', `/shopkeeper/products/${rice.sizes[1].id}/stock`, { token: shop, body: { change: 2, reason: 'restock' } });
  assert.deepEqual(await history(rice.sizes[0].id), [['initial', 25]]);
  assert.deepEqual(await history(rice.sizes[1].id), [['restock', 10], ['initial', 8]]);
  const list = (await api.call('GET', '/stores/2/products', { query: { ...HOME, pageSize: 10 } })).data;
  assert.deepEqual([list.items.length, list.total, list.hasMore], [10, 29, true]);
});

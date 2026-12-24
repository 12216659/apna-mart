// Admin API: access control, statistics, products, categories, people lists.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { HOME, PNG, placeOrder, start } from './helpers.mjs';

let api;
let t;
before(async () => {
  api = await start();
});
beforeEach(async () => {
  await api.reset();
  t = { customer: await api.login('customer_dev'), shop: await api.login('shop_dev'), rider: await api.login('rider_dev'), admin: await api.login('admin_dev') };
});
after(() => api.close());

const admin = (method, path, o = {}) => api.call(method, path, { token: t.admin, ...o });

const ADMIN_ROUTES = [
  ['GET', '/admin/dashboard'],
  ['POST', '/admin/uploads/image'],
  ['GET', '/admin/products'],
  ['GET', '/admin/products/p_milk'],
  ['PATCH', '/admin/products/p_milk'],
  ['POST', '/admin/products/p_milk/block'],
  ['POST', '/admin/products/p_milk/remove'],
  ['GET', '/admin/categories'],
  ['POST', '/admin/categories'],
  ['PATCH', '/admin/categories/cat_veg'],
  ['GET', '/admin/shopkeepers'],
  ['GET', '/admin/customers'],
  ['GET', '/admin/partners'],
  ['GET', '/admin/users/usr_customer_dev'],
  ['GET', '/admin/users/usr_customer_dev/orders'],
  ['POST', '/admin/users/usr_customer_dev/suspend'],
  ['POST', '/admin/users/usr_shop_dev/reset-access'],
  ['GET', '/admin/applications'],
  ['POST', '/admin/applications/app_seed_store/approve'],
  ['POST', '/admin/applications/app_seed_partner/approve'],
  ['GET', '/admin/usernames/available'],
  ['GET', '/admin/stores'],
  ['POST', '/admin/stores/st_dev2/status'],
  ['GET', '/admin/range-requests'],
  ['GET', '/admin/settings'],
  ['PATCH', '/admin/settings'],
  ['GET', '/admin/reports'],
  ['GET', '/admin/orders/any'],
  ['POST', '/admin/orders/any/cancel'],
];

test('every admin route refuses customers, shopkeepers, partners and visitors', async () => {
  for (const [method, path] of ADMIN_ROUTES) {
    const body = method === 'GET' ? undefined : { suspended: true, reason: 'test reason', title: 'Hack' };
    assert.equal((await api.call(method, path, { body })).status, 401, `${method} ${path} without a session`);
    assert.equal((await api.call(method, path, { body, token: 'acc_made_up' })).status, 401, `${method} ${path} with a made-up token`);
    for (const role of ['customer', 'shop', 'rider']) {
      const r = await api.call(method, path, { token: t[role], body });
      assert.deepEqual([r.status, r.error.code], [403, 'FORBIDDEN'], `${method} ${path} as ${role}`);
    }
  }
  assert.equal((await admin('GET', '/admin/dashboard')).data.stats.users.suspended, 0); // nothing was changed on the way
});

test('the live-orders list is gone, single orders and reports stay', async () => {
  const placed = await placeOrder(api, t.customer);
  assert.equal((await admin('GET', '/admin/orders')).status, 404);
  const dashboard = (await admin('GET', '/admin/dashboard')).data;
  assert.equal(dashboard.pipeline, undefined);
  assert.equal(dashboard.today, undefined);
  assert.equal((await admin('GET', `/admin/orders/${placed.data.id}`)).data.orderNumber, placed.data.orderNumber);
  assert.equal((await admin('GET', '/admin/reports')).data.orders, 1);
});

test('dashboard figures come from the database', async () => {
  assert.deepEqual((await admin('GET', '/admin/dashboard')).data.stats, {
    users: { total: 5, active: 3, suspended: 0 },
    customers: 1,
    shopkeepers: 1,
    stores: { total: 4, active: 4, suspended: 0 },
    partners: { total: 1, active: 1 },
    products: { total: 28, blocked: 0 },
  });
  for (const id of ['usr_shop_dev', 'usr_rider_dev', 'usr_customer_dev']) await admin('POST', `/admin/users/${id}/suspend`, { body: { suspended: true, reason: 'Policy check' } });
  await admin('POST', '/admin/products/p_milk/block', { body: { blocked: true, reason: 'Wrong label' } });
  await admin('POST', '/admin/products/p_curd/remove', { body: { reason: 'Duplicate' } });
  const now = (await admin('GET', '/admin/dashboard')).data.stats;
  assert.deepEqual(now.users, { total: 5, active: 0, suspended: 3 });
  assert.deepEqual(now.stores, { total: 4, active: 3, suspended: 1 });
  assert.deepEqual(now.partners, { total: 1, active: 0 });
  assert.deepEqual(now.products, { total: 27, blocked: 1 });
});

test('banners are gone from the home page, the dashboard and the admin routes', async () => {
  const home = await api.call('GET', '/home', { query: HOME });
  assert.equal(home.status, 200);
  assert.ok(!('banners' in home.data));
  assert.ok(home.data.categories.length && home.data.nearbyStores.length);
  assert.equal((await admin('GET', '/admin/banners')).status, 404);
});

test('uploads: only real JPG, PNG and WebP photos up to 5 MB', async () => {
  const up = (body) => admin('POST', '/admin/uploads/image', { body });
  assert.equal((await up({ contentType: 'image/svg+xml', base64: PNG })).status, 400);
  assert.equal((await up({ contentType: 'image/jpeg', base64: PNG })).status, 400); // a PNG that claims to be a JPG
  assert.equal((await up({ contentType: 'image/png', base64: 'not base64!' })).status, 400);
  const photo = (mb) => Buffer.concat([Buffer.from(PNG, 'base64'), Buffer.alloc(Math.round(mb * 1024 * 1024) - 70)]).toString('base64');
  assert.equal((await up({ contentType: 'image/png', base64: photo(4.9), folder: 'products' })).status, 201); // was refused at 1 MB
  const tooBig = await up({ contentType: 'image/png', base64: photo(5.2), folder: 'products' });
  assert.deepEqual([tooBig.status, tooBig.error.fieldErrors.image], [413, 'This photo is larger than 5 MB. Choose a smaller one.']);
});

test('products: search, filter by category, store and state, with prices and stock', async () => {
  const list = async (query) => (await admin('GET', '/admin/products', { query })).data;
  const all = await list({});
  assert.deepEqual([all.total, all.items.length, all.hasMore], [28, 25, true]);
  assert.deepEqual((await list({ q: 'MILK' })).items.map((p) => p.productId), ['p_bread', 'p_milk']);
  assert.ok((await list({ categoryId: 'cat_dairy' })).items.every((p) => p.categoryId === 'cat_dairy'));
  const one = (await list({ storeId: 'st_dev2', q: 'milk', categoryId: 'cat_dairy' })).items[0];
  assert.equal(one.storesCount, 1);
  assert.equal(one.minPrice, one.maxPrice);
  assert.equal((await list({ q: "%' or 1=1 --" })).total, 0);
  const detail = (await admin('GET', '/admin/products/p_milk')).data;
  assert.ok(detail.imageUrl && detail.stores.length >= 2 && detail.stores.every((s) => s.price > 0 && s.storeName));
  assert.equal((await admin('GET', '/admin/products/nope')).status, 404);
});

test('products: hiding and removing one takes it out of stores and carts', async () => {
  await api.call('POST', '/cart/items', { token: t.customer, body: { storeId: 'st_dev2', productId: 'p_curd' } });
  const inStore = async () => (await api.call('GET', '/stores/st_dev2/products/p_curd', { query: HOME })).status;
  assert.equal((await admin('POST', '/admin/products/p_curd/block', { body: { blocked: true } })).status, 400); // needs a reason
  assert.equal((await admin('POST', '/admin/products/p_curd/block', { body: { blocked: true, reason: 'Wrong label' } })).data.blocked, true);
  assert.equal(await inStore(), 404);
  const cart = (await api.call('GET', '/cart', { token: t.customer })).data.shops[0].items[0];
  assert.deepEqual([cart.availableQuantity, cart.stockStatus], [0, 'out_of_stock']);
  const shopSide = await api.call('PATCH', '/shopkeeper/products/sp_st_dev2_p_curd', { token: t.shop, body: { isActive: true } });
  assert.equal(shopSide.error.code, 'PRODUCT_BLOCKED');
  await admin('POST', '/admin/products/p_curd/block', { body: { blocked: false } });
  assert.equal(await inStore(), 200);

  assert.equal((await admin('POST', '/admin/products/p_curd/remove', { body: {} })).status, 400);
  assert.equal((await admin('POST', '/admin/products/p_curd/remove', { body: { reason: 'Duplicate listing' } })).data.removed, true);
  assert.equal(await inStore(), 404);
  assert.equal((await api.call('GET', '/cart', { token: t.customer })).data.itemCount, 0);
  assert.equal((await admin('GET', '/admin/products/p_curd')).status, 404);
  assert.equal((await api.call('GET', '/shopkeeper/products', { token: t.shop, query: { q: 'curd' } })).data.total, 0);
});

test('products: a removed product stays on past orders', async () => {
  const order = (await placeOrder(api, t.customer)).data;
  await admin('POST', '/admin/products/p_ghee/remove', { body: { reason: 'No longer sold' } });
  assert.equal((await api.call('GET', `/orders/${order.id}`, { token: t.customer })).data.items[0].name, 'Cow Ghee');
});

test('products: edits reach customers; duplicates can be found', async () => {
  const bad = await admin('PATCH', '/admin/products/p_milk', { body: { name: '', mrp: -1, categoryId: 'nope' } });
  assert.deepEqual(Object.keys(bad.error.fieldErrors).sort(), ['categoryId', 'mrp', 'name']);
  await admin('PATCH', '/admin/products/p_milk', { body: { name: 'Toned Milk (Fresh)', description: 'Pasteurised' } });
  assert.equal((await api.call('GET', '/stores/st_dev2/products/p_milk', { query: HOME })).data.name, 'Toned Milk (Fresh)');
  await api.call('POST', '/shopkeeper/products', { token: t.shop, body: { name: 'tomato', unitLabel: '1 KG', categoryId: 'cat_veg', price: 30, stock: 5 } });
  const dup = (await admin('GET', '/admin/products', { query: { status: 'duplicate' } })).data;
  assert.equal(dup.total, 2);
  assert.ok(dup.items.every((p) => p.possibleDuplicate));
});

test('categories: add, rename, hide, reorder', async () => {
  const made = await admin('POST', '/admin/categories', { body: { name: 'Pet Care' } });
  assert.equal(made.status, 201);
  assert.equal((await admin('POST', '/admin/categories', { body: { name: 'pet care' } })).error.code, 'DUPLICATE');
  assert.equal((await admin('PATCH', `/admin/categories/${made.data.id}`, { body: { name: 'Bakery' } })).error.code, 'DUPLICATE');
  await admin('POST', '/admin/categories/cat_dairy/move', { body: { direction: 'up' } });
  assert.equal((await api.call('GET', '/categories')).data[0].id, 'cat_dairy');
  await admin('PATCH', '/admin/categories/cat_dairy', { body: { isActive: false } });
  assert.ok(!(await api.call('GET', '/categories')).data.some((c) => c.id === 'cat_dairy'));
  assert.equal((await api.call('GET', '/stores/st_dev2/products/p_milk', { query: HOME })).status, 404);
});

test('customers: search by name, username or phone; profile with orders and activity; paged order history', async () => {
  const find = async (q) => (await admin('GET', '/admin/customers', { query: { q } })).data.total;
  assert.deepEqual([await find('dev cust'), await find('customer_dev'), await find('9000000001'), await find('zzz')], [1, 1, 1, 0]);
  for (let i = 0; i < 2; i += 1) await placeOrder(api, t.customer, { productId: 'p_rice' });
  const p = (await admin('GET', '/admin/users/usr_customer_dev')).data;
  assert.equal(p.phone, '+919000000001');
  assert.equal(p.orders, 2);
  assert.equal(p.recentOrders.length, 2);
  assert.ok(p.createdAt && p.lastLoginAt && p.activity.lastOrderAt && p.activity.savedAddresses === 1);
  const page = (await admin('GET', '/admin/users/usr_customer_dev/orders', { query: { page: 2, pageSize: 1 } })).data;
  assert.deepEqual([page.items.length, page.total, page.hasMore], [1, 2, false]);
});

test('shopkeepers and partners: lists show the store, its state and delivery availability', async () => {
  const shop = (await admin('GET', '/admin/shopkeepers', { query: { q: 'fresh mart' } })).data.items[0];
  assert.deepEqual([shop.store.id, shop.store.isLive, shop.store.serviceRadiusMetres], ['st_dev2', true, 500]);
  const rider = async () => (await admin('GET', '/admin/partners', { query: { status: 'active' } })).data.items[0].deliveryState;
  assert.equal(await rider(), 'offline');
  await api.call('PATCH', '/delivery/status', { token: t.rider, body: { online: true } });
  await api.call('POST', '/delivery/location', { token: t.rider, body: { latitude: 17.4365, longitude: 78.45 } });
  assert.equal(await rider(), 'available');
  assert.equal((await admin('GET', '/admin/partners', { query: { status: 'pending' } })).data.items[0].deliveryState, 'not_eligible');
});

test('applications: approve and reject a partner and a shop, with history', async () => {
  assert.equal((await admin('POST', '/admin/applications/app_seed_partner/reject', { body: {} })).status, 400);
  assert.equal((await admin('POST', '/admin/applications/app_seed_partner/approve', { body: {} })).data.status, 'approved');
  assert.equal((await admin('POST', '/admin/applications/app_seed_partner/reject', { body: { reason: 'Too late' } })).error.code, 'ALREADY_DECIDED');
  const rider = (await admin('GET', '/admin/users/usr_rider_pending')).data;
  assert.deepEqual([rider.status, rider.history[0].from, rider.history[0].to, rider.history[0].by], ['active', 'pending', 'active', 'Dev Admin']);

  const ok = await admin('POST', '/admin/applications/app_seed_store/approve', { body: { username: 'corner_kirana' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.error));
  const { temporaryPassword } = ok.data.credentials;
  const token = await api.login('corner_kirana', temporaryPassword);
  assert.equal((await api.call('GET', '/shopkeeper/dashboard', { token })).error.code, 'PASSWORD_CHANGE_REQUIRED');
  const changed = await api.call('POST', '/auth/password/change', { token, body: { currentPassword: temporaryPassword, newPassword: 'MyShop2026' } });
  assert.equal((await api.call('GET', '/shopkeeper/store', { token: changed.data.accessToken })).data.name, 'Corner Kirana (dev sample)');
  assert.equal((await api.call('GET', '/users/me', { token })).status, 401); // the old session ended
});

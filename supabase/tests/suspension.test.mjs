// Suspending and reactivating accounts: enforced by the backend, at once, whatever the app does.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { DEV_PASSWORD } from '../dev/backend.mjs';
import { HOME, goOnline, makeReady, placeOrder, start } from './helpers.mjs';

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

const suspend = (id, suspended = true, reason = 'Policy violation') => api.call('POST', `/admin/users/${id}/suspend`, { token: t.admin, body: { suspended, reason } });
const tryLogin = (identifier) => api.call('POST', '/auth/login', { body: { identifier, password: DEV_PASSWORD } });
const order = async (id, token = t.customer) => (await api.call('GET', `/orders/${id}`, { token })).data;

test('a reason is required; admins, pending accounts and unknown ids are refused', async () => {
  assert.equal((await suspend('usr_customer_dev', true, '')).error.code, 'VALIDATION_ERROR');
  assert.equal((await suspend('usr_customer_dev', true, 'x'.repeat(301))).error.code, 'VALIDATION_ERROR');
  assert.equal((await suspend('usr_admin_dev')).error.code, 'FORBIDDEN');
  assert.equal((await suspend('usr_rider_pending')).error.code, 'INVALID_STATUS');
  assert.equal((await suspend('nope')).status, 404);
  assert.equal((await api.call('POST', '/admin/users/usr_customer_dev/suspend', { token: t.admin, body: { suspended: 'yes' } })).status, 400);
});

test('customer: session ends at once, no login or refresh, no orders; reactivation restores access; history is kept', async () => {
  const session = (await tryLogin('customer_dev')).data;
  const placed = (await placeOrder(api, t.customer)).data;
  assert.equal((await suspend('usr_customer_dev')).data.status, 'suspended');

  for (const token of [t.customer, session.accessToken]) assert.equal((await api.call('GET', '/users/me', { token })).status, 401);
  assert.equal((await api.call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } })).status, 401);
  const login = await tryLogin('customer_dev');
  assert.deepEqual([login.status, login.error.code, login.error.details.reason], [403, 'ACCOUNT_SUSPENDED', 'Policy violation']);
  assert.equal((await api.call('POST', '/orders', { token: t.customer, headers: { 'idempotency-key': 'x' }, body: {} })).status, 401);
  // Logging in with a code is blocked too.
  const otp = (await api.call('POST', '/auth/otp/request', { body: { phone: '+919000000001', purpose: 'phone_login' } })).data;
  assert.equal((await api.call('POST', '/auth/otp/verify', { body: { verificationId: otp.verificationId, code: api.lastCode('phone_login') } })).error.code, 'ACCOUNT_SUSPENDED');
  // The order already placed is still there for the shop.
  assert.equal((await api.call('GET', `/shopkeeper/orders/${placed.id}`, { token: t.shop })).data.status, 'placed');

  await suspend('usr_customer_dev', true, 'Tapped twice'); // no second entry
  const back = (await suspend('usr_customer_dev', false, 'Appeal accepted')).data;
  assert.deepEqual([back.status, back.statusReason], ['active', null]);
  assert.deepEqual(back.history.map((h) => [h.from, h.to, h.reason, h.by]), [
    ['suspended', 'active', 'Appeal accepted', 'Dev Admin'],
    ['active', 'suspended', 'Policy violation', 'Dev Admin'],
  ]);
  assert.equal((await placeOrder(api, await api.login('customer_dev'), { productId: 'p_rice' })).status, 201);
});

test('shopkeeper: the store disappears, its products can not be bought, the panel is closed', async () => {
  await api.call('POST', '/cart/items', { token: t.customer, body: { storeId: 'st_dev2', productId: 'p_ghee' } });
  await api.call('POST', '/favourites/stores/st_dev2', { token: t.customer });
  await suspend('usr_shop_dev');

  assert.deepEqual((await api.call('GET', '/stores/nearby', { query: HOME })).data.items.map((s) => s.id), ['st_dev1', 'st_dev3']);
  assert.equal((await api.call('GET', '/stores/st_dev2', { query: HOME })).error.code, 'STORE_NOT_FOUND');
  assert.equal((await api.call('GET', '/stores/st_dev2/products/p_milk', { query: HOME })).status, 404);
  const found = (await api.call('GET', '/search', { query: { ...HOME, q: 'milk' } })).data.items;
  assert.ok(found.length && found.every((p) => p.storeId !== 'st_dev2'));
  const home = (await api.call('GET', '/home', { query: HOME })).data;
  assert.ok([...home.popularProducts, ...home.topDeals].every((p) => p.storeId !== 'st_dev2'));
  assert.equal((await api.call('POST', '/cart/items', { token: t.customer, body: { storeId: 'st_dev2', productId: 'p_curd' } })).status, 404);
  // A cart filled before the suspension can't be checked out.
  const cart = (await api.call('GET', '/cart', { token: t.customer })).data.shops[0];
  assert.deepEqual([cart.store.isOpen, cart.store.availability], [false, 'temporarily_unavailable']);
  const preview = (await api.call('POST', '/checkout/preview', { token: t.customer, body: { storeId: 'st_dev2', fulfilment: 'delivery' } })).data;
  assert.deepEqual([preview.canPlace, preview.blockers[0].code], [false, 'STORE_UNAVAILABLE']);
  const fav = (await api.call('GET', '/favourites', { token: t.customer, query: HOME })).data.stores[0];
  assert.deepEqual([fav.inRange, fav.isOpen], [false, false]);

  for (const path of ['/shopkeeper/dashboard', '/shopkeeper/products', '/shopkeeper/orders']) assert.equal((await api.call('GET', path, { token: t.shop })).status, 401);
  assert.equal((await api.call('PATCH', '/shopkeeper/store', { token: t.shop, body: { availability: 'open' } })).status, 401);
  assert.equal((await tryLogin('shop_dev')).error.code, 'ACCOUNT_SUSPENDED');

  await suspend('usr_shop_dev', false);
  assert.ok((await api.call('GET', '/stores/nearby', { query: HOME })).data.items.some((s) => s.id === 'st_dev2'));
  assert.equal((await api.call('POST', '/cart/items', { token: t.customer, body: { storeId: 'st_dev2', productId: 'p_curd' } })).status, 200);
});

test('shopkeeper: new orders are cancelled, refunded and restocked; accepted ones wait for the admin', async () => {
  const stock = async () => (await api.db.q("select stock from app.store_products where id = 'sp_st_dev2_p_atta'", []))[0].stock;
  const before = await stock();
  const buy = async (o) => (await placeOrder(api, t.customer, { productId: 'p_atta', ...o })).data;
  const accepted = await buy();
  await api.call('POST', `/shopkeeper/orders/${accepted.id}/actions`, { token: t.shop, body: { action: 'accept' } });
  const fresh = await buy();
  const paid = await buy({ paymentMethod: 'upi' });
  await api.call('POST', `/orders/${paid.id}/payment/test-result`, { token: t.customer, body: { result: 'success' } });
  const unpaid = await buy({ paymentMethod: 'upi' });
  assert.equal(await stock(), before - 4);

  const after = (await suspend('usr_shop_dev')).data;
  for (const o of [fresh, paid, unpaid]) assert.equal((await order(o.id)).status, 'cancelled');
  assert.equal((await order(paid.id)).payment.status, 'refund_pending');
  assert.equal((await order(unpaid.id)).payment.status, 'cancelled');
  assert.equal((await order(accepted.id)).status, 'confirmed'); // not lost
  assert.equal(await stock(), before - 1);
  assert.deepEqual(after.openOrders.map((o) => o.id), [accepted.id]);
  const told = (await api.call('GET', '/notifications', { token: t.customer })).data.items.filter((n) => n.type === 'order_cancelled_admin');
  assert.equal(told.length, 3);

  const closed = await api.call('POST', `/admin/orders/${accepted.id}/cancel`, { token: t.admin, body: { reason: 'Store suspended' } });
  assert.equal(closed.data.status, 'cancelled');
  assert.equal(await stock(), before);
});

test('partner: an order not collected yet goes to someone else; no offers, no accepting', async () => {
  const o = (await placeOrder(api, t.customer)).data;
  await makeReady(api, t.shop, o.id);
  await goOnline(api, t.rider);
  assert.equal((await api.call('POST', `/delivery/offers/${o.id}/accept`, { token: t.rider })).status, 200);
  await suspend('usr_rider_dev');
  assert.equal((await order(o.id)).status, 'ready');
  assert.equal((await order(o.id)).delivery, null);
  assert.equal((await api.call('GET', '/delivery/offers', { token: t.rider })).status, 401);
  assert.equal((await api.call('POST', `/delivery/offers/${o.id}/accept`, { token: t.rider })).status, 401);
  assert.equal((await api.call('PATCH', '/delivery/status', { token: t.rider, body: { online: true } })).status, 401);
  assert.equal((await tryLogin('rider_dev')).error.code, 'ACCOUNT_SUSPENDED');

  // Another approved partner can take it.
  await api.call('POST', '/admin/applications/app_seed_partner/approve', { token: t.admin, body: {} });
  const second = await api.login('rider_pending');
  await goOnline(api, second);
  assert.deepEqual((await api.call('GET', '/delivery/offers', { token: second })).data.items.map((x) => x.orderId), [o.id]);
  assert.equal((await api.call('POST', `/delivery/offers/${o.id}/accept`, { token: second })).status, 200);
});

test('partner with an order in hand may finish that delivery and nothing else, then is signed out', async () => {
  const o = (await placeOrder(api, t.customer)).data;
  const next = (await placeOrder(api, t.customer, { productId: 'p_rice' })).data;
  await makeReady(api, t.shop, o.id);
  await makeReady(api, t.shop, next.id);
  await goOnline(api, t.rider);
  await api.call('POST', `/delivery/offers/${o.id}/accept`, { token: t.rider });
  await api.call('POST', `/delivery/assignments/${o.id}/pickup`, { token: t.rider });
  const after = (await suspend('usr_rider_dev')).data;
  assert.deepEqual([after.deliveryState, after.openOrders.length], ['not_eligible', 1]);

  assert.equal((await api.call('GET', '/delivery/assignments/current', { token: t.rider })).data.orderId, o.id);
  assert.equal((await api.call('POST', '/delivery/location', { token: t.rider, body: { latitude: 17.437, longitude: 78.449 } })).status, 200);
  assert.deepEqual((await api.call('GET', '/delivery/offers', { token: t.rider })).data, { items: [], reason: 'SUSPENDED' });
  assert.equal((await api.call('POST', `/delivery/offers/${next.id}/accept`, { token: t.rider })).error.code, 'ACCOUNT_SUSPENDED');
  assert.equal((await api.call('GET', '/cart', { token: t.rider })).error.code, 'ACCOUNT_SUSPENDED');
  const code = (await api.call('GET', `/orders/${o.id}/delivery-otp`, { token: t.customer })).data.code;
  assert.equal((await api.call('POST', `/delivery/assignments/${o.id}/deliver`, { token: t.rider, body: { otp: code } })).data.status, 'delivered');
  assert.equal((await api.call('GET', '/delivery/me', { token: t.rider })).status, 401);
  assert.equal((await tryLogin('rider_dev')).error.code, 'ACCOUNT_SUSPENDED');
});

test('the status change and the admin action are both recorded', async () => {
  await suspend('usr_shop_dev');
  await suspend('usr_shop_dev', false);
  const log = await api.db.q("select action, admin_id from app.admin_audit_log where target_id = 'usr_shop_dev' order by id", []);
  assert.deepEqual(log.map((x) => [x.action, x.admin_id]), [
    ['account_suspend', 'usr_admin_dev'],
    ['account_reactivate', 'usr_admin_dev'],
  ]);
});

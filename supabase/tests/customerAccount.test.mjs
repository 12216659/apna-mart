// A customer's own account: profile, phone, password, deletion, support, ratings and abuse limits.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { createBackend, DEV_PASSWORD } from '../dev/backend.mjs';
import { ADDRESS, HOME, PNG, goOnline, makeReady, placeOrder, shopAction, start } from './helpers.mjs';

let api;
let t;
const pushed = [];
const signals = [];
before(async () => {
  api = await start({ push: async (messages) => pushed.push(...messages), live: { url: 'https://x.supabase.co', key: 'public', publish: async (topics) => signals.push(topics) } });
});
beforeEach(async () => {
  await api.reset();
  pushed.length = 0;
  t = { customer: await api.login('customer_dev'), shop: await api.login('shop_dev'), rider: await api.login('rider_dev'), admin: await api.login('admin_dev') };
});
after(() => api.close());

const post = (path, body, token = t.customer) => api.call('POST', path, { token, body });
const get = (path, token = t.customer) => api.call('GET', path, { token });
const NEW_PHONE = '+919812345678';
const askCode = async (path, body, purpose, token) => ({ verificationId: (await post(path, body, token)).data.verificationId, code: api.lastCode(purpose) });
const types = async (token = t.customer) => (await get('/notifications', token)).data.items.map((n) => n.type);

/** A customer who signed up with a phone code, so without a password. */
async function signUp(phone = NEW_PHONE, username = 'asha_r') {
  const otp = (await post('/auth/otp/request', { phone, purpose: 'register' }, null)).data;
  const r = await post('/auth/register', { fullName: 'Asha Rao', username, phone, acceptedTerms: true, verificationId: otp.verificationId, code: api.lastCode('register') }, null);
  assert.equal(r.status, 201, JSON.stringify(r.error));
  return r.data;
}
/** Delivered to the customer, OTP and all. */
async function deliveredOrder() {
  const { id } = (await placeOrder(api, t.customer)).data;
  await makeReady(api, t.shop, id);
  await goOnline(api, t.rider);
  for (const path of [`/delivery/offers/${id}/accept`, `/delivery/assignments/${id}/pickup`]) assert.equal((await post(path, {}, t.rider)).status, 200, path);
  const otp = (await get(`/orders/${id}/delivery-otp`)).data.code;
  const done = await post(`/delivery/assignments/${id}/deliver`, { otp }, t.rider);
  assert.equal(done.status, 200, JSON.stringify(done.error));
  return id;
}

test('profile: name and username change by the sign-up rules; role, status and phone can not be set', async () => {
  const edit = (body, token = t.customer) => api.call('PATCH', '/users/me', { token, body });
  const saved = (await edit({ fullName: ' Ravi Kumar ', username: 'Ravi_K', role: 'admin', status: 'x', phone: NEW_PHONE })).data;
  assert.deepEqual([saved.fullName, saved.username, saved.role, saved.status, saved.phone], ['Ravi Kumar', 'ravi_k', 'customer', 'active', '+919000000001']);
  assert.equal((await edit({ username: 'ravi_two' })).error.code, 'USERNAME_CHANGE_TOO_SOON');
  assert.equal((await edit({ fullName: 'Ravi', username: 'ravi_k' })).status, 200, 'an unchanged username is fine');
  assert.ok((await edit({ fullName: 'R' })).error.fieldErrors.fullName);
  const other = await signUp();
  assert.equal((await edit({ username: 'ravi_k' }, other.accessToken)).error.code, 'USERNAME_TAKEN');
  assert.equal((await edit({ username: '1bad' }, other.accessToken)).error.code, 'VALIDATION_ERROR');
  assert.equal((await edit({ fullName: 'No One' }, null)).status, 401);
  for (const token of [t.shop, t.rider, t.admin]) assert.equal((await edit({ fullName: 'Other Role' }, token)).status, 403);
});

test('profile photo: checked, replaced and removed, leaving no old pictures behind', async () => {
  const upload = () => post('/users/me/avatar', { base64: PNG, contentType: 'image/png' });
  const first = (await upload()).data.avatarUrl;
  const second = (await upload()).data.avatarUrl;
  assert.notEqual(first, second);
  assert.equal(api.images.size, 1);
  assert.equal((await post('/users/me/avatar', { base64: 'aGVsbG8=', contentType: 'image/png' })).status, 400);
  assert.equal((await api.call('DELETE', '/users/me/avatar', { token: t.customer })).data.avatarUrl, null);
  assert.equal(api.images.size, 0);
});

test('mobile number: changes only with the code sent to the new number, and signs out other devices', async () => {
  const elsewhere = await api.login('customer_dev');
  const proof = await askCode('/users/me/phone', { phone: NEW_PHONE }, 'change_phone');
  // The code can't be used to log in, by someone else, or for another purpose.
  assert.equal((await post('/auth/otp/verify', proof, null)).error.code, 'VERIFICATION_EXPIRED');
  assert.equal((await post('/users/me/delete', proof)).error.code, 'VERIFICATION_EXPIRED');
  const stranger = await signUp('+919812345679', 'stranger');
  assert.equal((await post('/users/me/phone/confirm', proof, stranger.accessToken)).error.code, 'VERIFICATION_EXPIRED');
  const wrong = await post('/users/me/phone/confirm', { ...proof, code: proof.code === '000000' ? '111111' : '000000' });
  assert.deepEqual([wrong.error.code, wrong.error.details.attemptsLeft], ['OTP_INVALID', 4]);

  const done = (await post('/users/me/phone/confirm', proof)).data;
  assert.equal(done.user.phone, NEW_PHONE);
  assert.equal((await get('/users/me', done.accessToken)).status, 200);
  for (const token of [elsewhere, t.customer]) assert.equal((await get('/users/me', token)).status, 401);
  assert.equal((await post('/users/me/phone/confirm', proof, done.accessToken)).error.code, 'VERIFICATION_EXPIRED');

  // A number in use is only revealed to someone who holds that phone.
  const taken = await askCode('/users/me/phone', { phone: '+919000000002' }, 'change_phone', done.accessToken);
  assert.equal((await post('/users/me/phone/confirm', taken, done.accessToken)).error.code, 'PHONE_EXISTS');
});

test('password: an account made with a phone code can set its first one; an existing one needs the old password', async () => {
  assert.equal((await post('/users/me/password', { newPassword: 'Another1pass' })).error.code, 'PASSWORD_EXISTS');
  const session = await signUp();
  assert.equal(session.user.hasPassword, false);
  assert.equal((await post('/users/me/password', { newPassword: 'Another1pass' }, session.accessToken)).error.code, 'VERIFICATION_EXPIRED');
  const proof = await askCode('/users/me/code', { purpose: 'set_password' }, 'set_password', session.accessToken);
  const done = await post('/users/me/password', { ...proof, newPassword: 'Another1pass' }, session.accessToken);
  assert.equal(done.data.user.hasPassword, true);
  assert.equal((await post('/auth/login', { identifier: 'asha_r', password: 'Another1pass' }, null)).status, 200);
});

test('deleting an account: not with an open order; then personal details are gone and the order stays', async () => {
  const orderId = (await placeOrder(api, t.customer)).data.id;
  assert.equal((await post('/users/me/code', { purpose: 'delete_account' })).error.code, 'ACTIVE_ORDERS');
  await post(`/orders/${orderId}/cancel`, { reason: 'Changed my mind' });
  await post('/users/me/avatar', { base64: PNG, contentType: 'image/png' });
  await post('/support/requests', { topic: 'other', message: 'Please call me back.' });
  assert.equal((await post('/users/me/delete', {})).error.code, 'VERIFICATION_EXPIRED');
  const proof = await askCode('/users/me/code', { purpose: 'delete_account' }, 'delete_account');

  // An order placed after the code was sent still blocks it.
  const late = (await placeOrder(api, t.customer)).data.id;
  assert.equal((await post('/users/me/delete', proof)).error.code, 'ACTIVE_ORDERS');
  await post(`/orders/${late}/cancel`, { reason: 'Changed my mind' });
  assert.deepEqual((await post('/users/me/delete', proof)).data, { deleted: true });

  assert.equal((await get('/users/me')).status, 401);
  assert.equal((await post('/auth/login', { identifier: 'customer_dev', password: DEV_PASSWORD }, null)).error.code, 'INVALID_CREDENTIALS');
  const [row] = await api.db.q("select * from app.users where id = 'usr_customer_dev'", []);
  assert.deepEqual([row.full_name, row.username, row.password_hash, row.avatar_url, row.status], ['Deleted customer', null, null, null, 'suspended']);
  assert.equal(api.images.size, 0);
  for (const table of ['addresses', 'sessions', 'notifications', 'support_requests']) assert.equal((await api.db.q(`select 1 from app.${table} where user_id = 'usr_customer_dev'`, [])).length, 0, table);
  const [order] = await api.db.q('select address from app.orders where id = $1', [orderId]);
  assert.deepEqual([order.address.house, order.address.latitude, order.address.city], [undefined, undefined, ADDRESS.city]);

  // Admin: gone from the list, still behind the order, and can't be switched back on. The number is free again.
  assert.ok(!(await get('/admin/customers', t.admin)).data.items.some((u) => u.id === 'usr_customer_dev'));
  assert.equal((await get(`/admin/orders/${orderId}`, t.admin)).status, 200);
  assert.equal((await post('/admin/users/usr_customer_dev/suspend', { suspended: false }, t.admin)).error.code, 'INVALID_STATUS');
  assert.equal((await signUp('+919000000001', 'customer_dev')).user.fullName, 'Asha Rao');
});

test('support: a request about an own order, answered by an admin; other people can not see it', async () => {
  const orderId = (await placeOrder(api, t.customer)).data.id;
  const ask = (body, token) => post('/support/requests', { topic: 'order', message: 'One item was missing.', orderId, ...body }, token);
  const r = (await ask()).data;
  assert.match(r.reference, /^SR-[A-Z2-9]{8}$/);
  assert.equal(r.status, 'open');
  assert.equal((await ask({ message: 'short' })).status, 400);
  assert.equal((await ask({ topic: 'nope' })).status, 400);
  assert.equal((await ask({}, t.shop)).status, 404, 'not their order');
  assert.equal((await ask({}, null)).status, 401);
  assert.equal((await get('/support/requests', t.shop)).data.total, 0);

  for (const token of [t.customer, t.shop, t.rider]) assert.equal((await get('/admin/support', token)).status, 403);
  assert.equal((await get('/admin/support', t.admin)).data.items[0].customer.name, 'Dev Customer');
  assert.equal((await post(`/admin/support/${r.id}/reply`, { reply: 'Sorry! We will sort it out.' }, t.admin)).data.status, 'answered');
  assert.equal((await get('/support/requests')).data.items[0].reply, 'Sorry! We will sort it out.');
  assert.equal((await types())[0], 'support_reply');
  assert.equal((await post(`/admin/support/${r.id}/close`, {}, t.admin)).data.status, 'closed');
  assert.equal((await post(`/admin/support/${r.id}/reply`, { reply: 'Again' }, t.admin)).error.code, 'ALREADY_CLOSED');

  for (let i = 0; i < 9; i += 1) assert.equal((await ask()).status, 201);
  assert.deepEqual([(await ask()).status, (await get('/support/requests')).data.total], [429, 10]);
});

test('support contacts come from the admin settings', async () => {
  assert.deepEqual((await get('/support', null)).data, { phone: null, email: null, hours: null });
  const save = (body) => api.call('PATCH', '/admin/settings', { token: t.admin, body });
  assert.equal((await save({ supportEmail: 'nope' })).status, 400);
  assert.equal((await save({ supportEmail: 'help@example.com', supportHours: '9–9' })).status, 200);
  await save({ partnerPay: 30 }); // saving something else keeps them
  assert.deepEqual((await get('/support', null)).data, { phone: null, email: 'help@example.com', hours: '9–9' });
});

test('ratings: only for an own finished order, once each, shown on the store', async () => {
  const store = async () => (await api.call('GET', '/stores/st_dev2', { query: HOME })).data;
  assert.equal((await store()).rating, null);
  const open = (await placeOrder(api, t.customer)).data;
  assert.equal(open.canReview, false);
  assert.equal((await post(`/orders/${open.id}/review`, { rating: 5 })).error.code, 'ORDER_NOT_COMPLETED');
  await post(`/orders/${open.id}/cancel`, { reason: 'Changed my mind' });
  const id = await deliveredOrder();
  for (const rating of [0, 6, 4.5, '5', undefined]) assert.equal((await post(`/orders/${id}/review`, { rating })).status, 400);
  assert.equal((await post(`/orders/${id}/review`, { rating: 5 }, t.shop)).status, 404);
  await post(`/orders/${id}/review`, { rating: 5 });
  assert.equal((await post(`/orders/${id}/review`, { rating: 4 })).data.rating, 4);
  const s = await store();
  assert.deepEqual([s.rating, s.ratingCount], [4, 1]);
  await api.db.q("update app.orders set completed_at = now() - interval '31 days' where id = $1", [id]);
  assert.equal((await post(`/orders/${id}/review`, { rating: 1 })).error.code, 'REVIEW_CLOSED');
});

test('notifications: welcome, preparing and suspension are sent once; phones get a push copy', async () => {
  const session = await signUp();
  assert.deepEqual(await types(session.accessToken), ['welcome']);
  await post('/notifications/devices', { token: 'ExponentPushToken[abc]', platform: 'android' });
  const { id } = (await placeOrder(api, t.customer)).data;
  for (const action of ['accept', 'start_preparing']) await shopAction(api, t.shop, id, action);
  await shopAction(api, t.shop, id, 'start_preparing'); // tapped twice
  await post('/admin/users/usr_customer_dev/suspend', { suspended: true, reason: 'Policy violation' }, t.admin);
  assert.deepEqual(
    pushed.map((m) => [m.to, m.data.type]),
    ['order_placed', 'order_accepted', 'order_preparing', 'account_suspended'].map((type) => ['ExponentPushToken[abc]', type])
  );
});

test('live updates: each change signals the people it concerns, on a topic only they are told', async () => {
  const topic = async (token) => (await get('/notifications/live', token)).data.topic;
  const [customer, shop, rider] = [await topic(), await topic(t.shop), await topic(t.rider)];
  assert.equal(new Set([customer, shop, rider]).size, 3);
  assert.match(customer, /^[0-9a-f]{64}$/);
  assert.equal((await get('/notifications/live', null)).status, 401);

  const signalled = async (action) => {
    signals.length = 0;
    const r = await action();
    assert.ok(r.status < 300, JSON.stringify(r.error));
    return new Set(signals.flat().filter((x) => [customer, shop, rider].includes(x))); // admins and the shared channel: next test
  };
  let id;
  const placed = await signalled(async () => {
    const r = await placeOrder(api, t.customer);
    id = r.data.id;
    return r;
  });
  assert.deepEqual(placed, new Set([customer, shop]));
  assert.deepEqual(await signalled(() => shopAction(api, t.shop, id, 'accept')), new Set([customer, shop]));
  for (const action of ['start_preparing', 'mark_ready']) await shopAction(api, t.shop, id, action);
  await goOnline(api, t.rider);
  assert.deepEqual(await signalled(() => post(`/delivery/offers/${id}/accept`, {}, t.rider)), new Set([customer, shop, rider]));
  signals.length = 0;
  assert.equal((await shopAction(api, t.shop, id, 'accept')).status, 409);
  assert.equal(signals.length, 0, 'nothing changed, nobody is told');
});

test('live updates: admins hear about new activity, and everyone hears about shop changes', async () => {
  const live = async (token) => (await get('/notifications/live', token)).data;
  const [mine, shop, admin] = [await live(), await live(t.shop), await live(t.admin)];
  assert.match(mine.catalogTopic, /^[0-9a-f]{64}$/);
  assert.equal(new Set([mine.catalogTopic, shop.catalogTopic, admin.catalogTopic]).size, 1); // one shared channel
  assert.ok(![mine.topic, shop.topic, admin.topic].includes(mine.catalogTopic));
  const catalog = mine.catalogTopic;

  const signalled = async (action) => {
    signals.length = 0;
    const r = await action();
    assert.ok(r.status < 300, JSON.stringify(r.error));
    return new Set(signals.flat());
  };
  // A new order: customer and shop as before, plus the admins and the shared channel (stock changed).
  assert.deepEqual(await signalled(() => placeOrder(api, t.customer)), new Set([mine.topic, shop.topic, admin.topic, catalog]));
  // A shop changes a price or closes: everyone looking at shops refreshes; admins are not told.
  assert.deepEqual(await signalled(() => api.call('PATCH', '/shopkeeper/products/sp_st_dev2_p_curd', { token: t.shop, body: { price: 33 } })), new Set([catalog]));
  assert.deepEqual(await signalled(() => api.call('PATCH', '/shopkeeper/store', { token: t.shop, body: { availability: 'closed' } })), new Set([catalog]));
  // A new customer signs up: the admins are told.
  const signedUp = await signalled(async () => {
    await signUp(); // checks its own result
    return { status: 201 };
  });
  assert.ok(signedUp.has(admin.topic));
  // A failed change tells nobody.
  signals.length = 0;
  assert.equal((await api.call('PATCH', '/shopkeeper/products/sp_st_dev2_p_curd', { token: t.shop, body: { price: -1 } })).status, 400);
  assert.equal(signals.length, 0);
});

test('codes are limited per number, and log-ins per address', async () => {
  const ask = () => post('/auth/otp/request', { phone: NEW_PHONE, purpose: 'phone_login' }, null);
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await ask()).status, 200);
    await api.db.q('update app.verifications set resend_at = now()', []);
  }
  assert.equal((await ask()).error.code, 'RATE_LIMITED');
  await api.db.q("update app.rate_limits set window_start = now() - interval '2 hours'", []);
  assert.equal((await ask()).status, 200, 'a new hour');

  const login = (ip) => api.call('POST', '/auth/login', { headers: { 'cf-connecting-ip': ip }, body: { identifier: 'customer_dev', password: DEV_PASSWORD } });
  assert.equal((await login('192.0.2.1')).status, 200);
  await api.db.q('update app.rate_limits set hits = 300', []);
  assert.equal((await login('192.0.2.1')).status, 429);
  assert.equal((await login('192.0.2.2')).status, 200);
});

test('one unit left: of two customers only one gets it', async () => {
  const other = (await signUp()).accessToken;
  await api.db.q("update app.store_products set stock = 1 where store_id = 'st_dev2' and product_id = 'p_ghee'", []);
  const attempts = [];
  for (const token of [t.customer, other]) {
    await post('/cart/items', { storeId: 'st_dev2', productId: 'p_ghee', quantity: 1, fulfilment: 'delivery' }, token);
    const addressId = (await post('/addresses', ADDRESS, token)).data.id;
    const { total } = (await post('/checkout/preview', { storeId: 'st_dev2', fulfilment: 'delivery', addressId }, token)).data;
    attempts.push({ token, headers: { 'idempotency-key': 'k' }, body: { storeId: 'st_dev2', fulfilment: 'delivery', addressId, paymentMethod: 'cod', expectedTotal: total } });
  }
  const placed = await Promise.all(attempts.map((a) => api.call('POST', '/orders', a)));
  assert.deepEqual(placed.map((r) => r.status).sort(), [201, 409]);
});

test('the private schema is closed: row level security on every table, nothing granted to the public', async () => {
  assert.deepEqual(await api.db.q("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind = 'r' and not c.relrowsecurity", []), []);
  assert.deepEqual(await api.db.q("select table_name, grantee from information_schema.role_table_grants where table_schema = 'app' and grantee in ('PUBLIC', 'anon', 'authenticated')", []), []);
});

test('a local database made before the latest migration is brought up to date and keeps its data', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'apna-'));
  const dataDir = join(dir, 'db');
  const old = await createBackend({ dataDir });
  const firstSchema = readFileSync(new URL('../migrations/20261216133331_core_schema.sql', import.meta.url), 'utf8');
  await old.pg.exec(`drop view app.listings; alter table app.products drop column variant_group_id, drop column variant_position; ${/create view app\.listings[^;]*;/.exec(firstSchema)[0]}
    drop view app.store_status; drop table app.reviews, app.support_requests, app.rate_limits, public.dev_migrations;
    alter table app.users drop column deleted_at, drop column username_changed_at;
    alter table app.platform_settings drop column support_phone, drop column support_email, drop column support_hours;
    update app.users set full_name = 'Kept' where id = 'usr_customer_dev';
    create view app.store_status with (security_invoker = true) as select s.*, least(s.service_radius_metres, p.max_service_radius_metres) as radius_metres,
      (s.is_active and coalesce(u.status = 'active', true)) as is_live, u.status as owner_status from app.stores s cross join app.platform_settings p left join app.users u on u.id = s.owner_id;`);
  await old.close();
  const now = await createBackend({ dataDir });
  assert.equal((await now.handle({ method: 'GET', path: '/stores/nearby', query: HOME })).status, 200);
  assert.equal((await now.db.q("select full_name from app.users where id = 'usr_customer_dev'", []))[0].full_name, 'Kept');
  await now.close();
  rmSync(dir, { recursive: true, force: true });
});

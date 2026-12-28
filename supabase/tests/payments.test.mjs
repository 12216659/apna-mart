// Online payments through PhonePe (phonepe.js, payments.js). PhonePe is always the simulator here:
// no test reaches the real service and no money moves.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { SIMULATED_KEYS, phonepeSimulator } from '../dev/phonepe.mjs';
import { phonepe, phonepeFromEnv } from '../functions/api/phonepe.js';
import { placeOrder, shopAction, start } from './helpers.mjs';

const HOOK = '/payments/phonepe/webhook';
const signals = [];
let sim;
let api;
let customer;
let shop;
let admin;
const gateway = (options = {}) => phonepe({ ...SIMULATED_KEYS, website: 'https://shop.example/', request: (...a) => sim.request(...a), ...options });
const sendWebhook = (headers, body) => api.call('POST', HOOK, { headers, body });
const row = (sql, values) => api.db.q(sql, values).then((r) => r[0]);
const stock = async () => (await row("select stock from app.store_products where store_id = 2 and product_id = 'p_ghee'", [])).stock;
const payment = async (id) => (await api.call('GET', `/orders/${id}/payment`, { token: customer })).data;
const attempts = (id) => api.db.q('select * from app.payment_attempts where order_id = $1 order by created_at, id', [id]);
const startPayment = (id, body = { returnTo: 'web' }) => api.call('POST', `/orders/${id}/payment/start`, { token: customer, body });
const uncheck = () => api.db.q("update app.payment_attempts set checked_at = checked_at - interval '1 hour', refund_checked_at = refund_checked_at - interval '1 hour'", []);
const refund = (id, token = admin) => api.call('POST', `/admin/orders/${id}/refund`, { token, body: {} });

/** An order waiting for its payment, with PhonePe's page open. */
async function waiting(options) {
  const placed = await placeOrder(api, customer, { paymentMethod: 'upi', ...options });
  assert.equal(placed.status, 201, JSON.stringify(placed.error));
  const started = await startPayment(placed.data.id);
  assert.equal(started.status, 200, JSON.stringify(started.error));
  return { id: placed.data.id, total: placed.data.total, attempt: (await attempts(placed.data.id))[0].id, started: started.data };
}
async function paid() {
  const o = await waiting();
  await sim.pay(o.attempt);
  return o;
}

before(async () => {
  sim = phonepeSimulator();
  api = await start({
    devSwitches: false,
    payments: gateway(),
    later: () => {}, // the background check runs only when a test asks for it
    live: { url: 'x', key: 'x', publish: async (topics) => signals.push(...topics) },
  });
});
beforeEach(async () => {
  await api.reset();
  sim = phonepeSimulator({ webhook: sendWebhook });
  [customer, shop, admin] = await Promise.all(['customer_dev', 'shop_dev', 'admin_dev'].map((u) => api.login(u)));
  signals.length = 0;
});
after(() => api.close());

// ---- the gateway client
test('payments stay off until every PhonePe setting is present', () => {
  for (const missing of [...Object.keys(SIMULATED_KEYS), 'website']) assert.equal(gateway({ [missing]: '' }), null, missing);
  assert.equal(gateway().sandbox, true);
  assert.equal(gateway({ environment: 'production' }).sandbox, false);
  assert.throws(() => gateway({ environment: 'prodution' }), /PHONEPE_ENV/); // a typing mistake must not take fake payments
});

test('the settings come from the environment; incomplete or mistyped ones switch payments off and say why', () => {
  const env = { PHONEPE_CLIENT_ID: 'a', PHONEPE_CLIENT_SECRET: 'top-secret', PHONEPE_CLIENT_VERSION: '1', PHONEPE_WEBHOOK_USER: 'u', PHONEPE_WEBHOOK_PASSWORD: 'p', WEBSITE_URL: 'https://shop.example' };
  const read = (values) => {
    const logs = [];
    return { gateway: phonepeFromEnv((name) => values[name], (t) => logs.push(t)), log: logs.join() };
  };
  assert.equal(read(env).gateway.sandbox, true);
  assert.deepEqual(read({ WEBSITE_URL: 'https://shop.example' }), { gateway: null, log: '' }); // never set up: nothing to report
  const incomplete = read({ ...env, PHONEPE_WEBHOOK_USER: undefined });
  assert.equal(incomplete.gateway, null);
  assert.match(incomplete.log, /PHONEPE_WEBHOOK_USER/);
  const mistyped = read({ ...env, PHONEPE_ENV: 'prodution' });
  assert.equal(mistyped.gateway, null);
  assert.match(mistyped.log, /PHONEPE_ENV/);
  assert.ok(!(incomplete.log + mistyped.log).includes('top-secret'));
});

test('production uses the production addresses and one token for many calls', async () => {
  const g = gateway({ environment: 'production' });
  await g.create({ id: 'pay_1', amount: 5000, method: 'card', expiresIn: 600, returnUrl: 'https://shop.example/' });
  await g.status('pay_1');
  assert.deepEqual(sim.calls.map((x) => x.url.replace('https://api.phonepe.com/apis', '').split('?')[0]), ['/identity-manager/v1/oauth/token', '/pg/checkout/v2/pay', '/pg/checkout/v2/order/pay_1/status']);
  assert.deepEqual(sim.orders.get('pay_1').modes, { version: 'V2', enabledPaymentModes: [{ type: 'CARD' }] });
});

test('a token PhonePe no longer accepts is replaced once', async () => {
  let refused = false;
  const once = phonepe({ ...SIMULATED_KEYS, website: 'https://shop.example', request: async (url, o) => (!refused && url.includes('/checkout/') ? ((refused = true), new Response('{}', { status: 401 })) : sim.request(url, o)) });
  assert.match((await once.create({ id: 'pay_2', amount: 5000, method: 'upi', expiresIn: 600, returnUrl: 'https://shop.example/' })).url, /^https:/);
});

// ---- paying
test('UPI and card can be chosen, and pickup can be ordered, once PhonePe is connected', async () => {
  for (const [fulfilment, ids] of [['delivery', ['upi', 'card', 'cod']], ['pickup', ['upi']]]) {
    const r = await api.call('GET', '/checkout/payment-methods', { token: customer, query: { fulfilment } });
    assert.deepEqual(r.data.filter((m) => m.available).map((m) => m.id), ids);
  }
  assert.equal((await placeOrder(api, customer, { fulfilment: 'pickup' })).status, 201);
});

test('starting a payment opens a PhonePe page for the server-side total, once', async () => {
  const o = await waiting();
  assert.match(o.started.checkoutUrl, /^https:\/\/pay\.phonepe\.test\//);
  assert.equal(o.started.gateway, 'phonepe');
  assert.equal(sim.orders.get(o.attempt).amount, Math.round(o.total * 100));
  assert.equal(sim.orders.get(o.attempt).returnUrl, `https://shop.example/payment-return.html?from=web&order=${o.id}`);
  assert.deepEqual(sim.orders.get(o.attempt).modes, { version: 'V2', enabledPaymentModes: [{ type: 'UPI' }] });
  assert.equal((await startPayment(o.id)).data.checkoutUrl, o.started.checkoutUrl); // pressed again: the same page
  assert.equal(sim.orders.size, 1);
});

test('the phone app comes back through the website page that opens the app', async () => {
  const { data } = await placeOrder(api, customer, { paymentMethod: 'upi' });
  await startPayment(data.id, { returnTo: 'app' });
  assert.equal([...sim.orders.values()][0].returnUrl, `https://shop.example/payment-return.html?from=app&order=${data.id}`);
});

test("nobody else can start or read a customer's payment", async () => {
  const o = await waiting();
  assert.equal((await api.call('POST', `/orders/${o.id}/payment/start`, { token: shop, body: {} })).status, 404);
  assert.equal((await api.call('POST', `/orders/${o.id}/payment/start`, { body: {} })).status, 401);
});

test('PhonePe not answering leaves the order waiting, and the customer can try again', async () => {
  const { data } = await placeOrder(api, customer, { paymentMethod: 'upi' });
  sim.failure = new Error('timeout');
  const r = await startPayment(data.id);
  assert.deepEqual([r.status, r.error.code], [502, 'PAYMENT_GATEWAY_FAILED']);
  assert.equal((await payment(data.id)).orderStatus, 'pending_payment');
  sim.failure = null;
  assert.equal((await startPayment(data.id)).status, 200);
  assert.ok(!api.logs.join('\n').includes(SIMULATED_KEYS.clientSecret));
});

test('the webhook confirms the payment: the shop gets the order and live signals go out', async () => {
  const o = await waiting();
  assert.equal((await api.call('GET', `/shopkeeper/orders/${o.id}`, { token: shop })).status, 404);
  signals.length = 0;
  await sim.pay(o.attempt);
  assert.ok(signals.length >= 2); // customer and shop refresh at once
  const p = await payment(o.id);
  assert.deepEqual([p.status, p.orderStatus], ['paid', 'placed']);
  assert.match(p.reference, /^OM/);
  assert.equal((await api.call('GET', `/shopkeeper/orders/${o.id}`, { token: shop })).status, 200);
});

test('a payment is confirmed with code logging on too (the local server)', async () => {
  await api.db.q('update app.platform_settings set log_sms = true', []);
  const o = await paid();
  assert.equal((await payment(o.id)).status, 'paid');
});

test('the same webhook twice places the order once', async () => {
  const o = await paid();
  await sim.pay(o.attempt);
  const { n } = await row("select count(*)::int as n from app.notifications where type = 'new_order' and data ->> 'orderId' = $1", [o.id]);
  assert.equal(n, 1);
});

test('a webhook without the right sign-in is refused, and a false one changes nothing', async () => {
  const o = await waiting();
  const body = { event: 'checkout.order.completed', payload: { merchantOrderId: o.attempt, state: 'COMPLETED', amount: o.total * 100 } };
  assert.equal((await sendWebhook({}, body)).status, 401);
  assert.equal((await sendWebhook({ authorization: 'a'.repeat(64) }, body)).status, 401);
  await sim.send(body.event, body.payload); // properly signed, but PhonePe itself says the payment is still open
  assert.equal((await payment(o.id)).orderStatus, 'pending_payment');
});

test('without any webhook, the open payment page finds out by itself', async () => {
  const o = await waiting();
  await sim.pay(o.attempt, 'COMPLETED', { notify: false });
  await uncheck();
  assert.equal((await payment(o.id)).status, 'paid');
});

test('without any webhook and with the app closed, the background check finds out', async () => {
  const o = await waiting();
  await sim.pay(o.attempt, 'COMPLETED', { notify: false });
  await uncheck();
  await api.handle.checkPayments();
  assert.equal((await row('select status from app.orders where id = $1', [o.id])).status, 'placed');
});

test('a payment of another amount never places the order', async () => {
  const o = await waiting();
  sim.orders.get(o.attempt).amount = 100;
  await sim.pay(o.attempt);
  assert.equal((await payment(o.id)).orderStatus, 'pending_payment');
  assert.match(api.logs.join('\n'), /amount/);
});

test('a failed payment can be tried again on a new page', async () => {
  const o = await waiting();
  await sim.pay(o.attempt, 'FAILED');
  assert.deepEqual([(await payment(o.id)).status, (await payment(o.id)).checkoutUrl], ['failed', null]);
  assert.equal((await startPayment(o.id)).status, 200);
  const list = await attempts(o.id);
  assert.equal(list.length, 2);
  await sim.pay(list.find((a) => a.status === 'pending').id);
  assert.equal((await payment(o.id)).status, 'paid');
});

// ---- time running out and late money
test('an order is not closed while PhonePe has not said how its payment ended', async () => {
  const before = await stock();
  const o = await waiting();
  await api.db.q("update app.orders set payment_expires_at = now() - interval '1 minute' where id = $1", [o.id]);
  assert.equal((await payment(o.id)).orderStatus, 'pending_payment');
  await sim.pay(o.attempt, 'FAILED');
  assert.equal((await payment(o.id)).status, 'expired');
  assert.equal(await stock(), before);
});

test('a payment PhonePe never decides stops holding the stock after half an hour', async () => {
  const o = await waiting();
  await api.db.q("update app.orders set payment_expires_at = now() - interval '31 minutes' where id = $1", [o.id]);
  assert.equal((await payment(o.id)).status, 'expired');
});

test('money that arrives after the customer cancelled waits for a refund and never reaches the shop', async () => {
  const o = await waiting();
  assert.equal((await api.call('POST', `/orders/${o.id}/payment/cancel`, { token: customer })).data.status, 'cancelled');
  await sim.pay(o.attempt);
  assert.equal((await payment(o.id)).status, 'refund_pending');
  assert.equal((await api.call('GET', `/shopkeeper/orders/${o.id}`, { token: shop })).status, 404);
  const dash = (await api.call('GET', '/admin/dashboard', { token: admin })).data;
  assert.deepEqual([dash.pending.refunds, dash.refunds[0].orderId, dash.refunds[0].amount], [1, o.id, o.total]);
});

test('cancelling just after paying keeps the paid order', async () => {
  const o = await waiting();
  await sim.pay(o.attempt, 'COMPLETED', { notify: false });
  assert.equal((await api.call('POST', `/orders/${o.id}/payment/cancel`, { token: customer })).error.code, 'PAYMENT_CLOSED');
  assert.equal((await payment(o.id)).status, 'paid');
});

// ---- refunds
test('a rejected paid order is refunded only when an admin says so, and only once', async () => {
  const o = await paid();
  await shopAction(api, shop, o.id, 'reject', 'Out of stock today');
  assert.equal(sim.refunds.size, 0);
  assert.equal((await refund(o.id, customer)).status, 403);
  const [a, b] = await Promise.all([refund(o.id), refund(o.id)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal(sim.refunds.size, 1);
  const [id, sent] = [...sim.refunds][0];
  assert.deepEqual([sent.originalMerchantOrderId, sent.amount], [o.attempt, Math.round(o.total * 100)]);
  assert.equal((a.data || b.data).refund.status, 'processing');
  assert.equal((await payment(o.id)).status, 'refund_pending'); // not "refunded" before PhonePe says so

  await sim.finishRefund(id);
  await sim.finishRefund(id); // repeated webhook
  assert.equal((await payment(o.id)).status, 'refunded');
  assert.equal((await row("select count(*)::int as n from app.notifications where type = 'payment_refunded'", [])).n, 1);
  assert.equal((await row("select count(*)::int as n from app.admin_audit_log where action = 'order_refund' and target_id = $1", [o.id])).n, 1);
  assert.equal((await refund(o.id)).error.code, 'NOTHING_TO_REFUND');
  assert.equal((await api.call('GET', '/admin/dashboard', { token: admin })).data.pending.refunds, 0);
});

test('an order that is going ahead can not be refunded', async () => {
  const o = await paid();
  assert.equal((await refund(o.id)).error.code, 'NOTHING_TO_REFUND');
});

test('a refund PhonePe declines can be tried again', async () => {
  const o = await paid();
  await shopAction(api, shop, o.id, 'reject', 'Out of stock today');
  await refund(o.id);
  await sim.finishRefund([...sim.refunds.keys()][0], 'FAILED');
  const seen = (await api.call('GET', `/admin/orders/${o.id}`, { token: admin })).data.refund;
  assert.deepEqual([seen.status, seen.canRefund, seen.error], ['failed', true, 'REFUND_DECLINED']);
  assert.equal((await refund(o.id)).data.refund.status, 'processing');
  assert.equal(sim.refunds.size, 2);
});

test('a refund without an answer is looked up, never sent twice', async () => {
  const o = await paid();
  await shopAction(api, shop, o.id, 'reject', 'Out of stock today');
  const real = sim.request;
  sim.request = async (url, options) => {
    const res = await real(url, options);
    if (options.method === 'POST' && url.endsWith('/refund')) throw new Error('timeout'); // it did arrive
    return res;
  };
  assert.equal((await refund(o.id)).data.refund.status, 'processing');
  assert.equal((await refund(o.id)).status, 409);
  sim.request = real;
  await sim.finishRefund([...sim.refunds.keys()][0], 'COMPLETED', { notify: false });
  await uncheck();
  await api.handle.checkPayments();
  assert.equal(sim.refunds.size, 1);
  assert.equal((await payment(o.id)).status, 'refunded');
});

test('the test-payment switch can not confirm an order once PhonePe is connected', async () => {
  await api.db.q('update app.platform_settings set test_payments = true', []);
  const o = await waiting();
  assert.equal((await api.call('POST', `/orders/${o.id}/payment/test-result`, { token: customer, body: { result: 'success' } })).status, 404);
});

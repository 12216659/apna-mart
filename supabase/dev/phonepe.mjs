// A stand-in for PhonePe on this machine: the same endpoints and answers as Standard Checkout v2, but no
// account, no network and no money. `request` replaces fetch in functions/api/phonepe.js; `pay` and
// `finishRefund` play the customer and the bank, then send the webhook the way PhonePe does.
import { createHash } from 'node:crypto';

export const SIMULATED_KEYS = {
  clientId: 'simulated-client',
  clientSecret: 'simulated-secret',
  clientVersion: '1',
  webhookUser: 'simulated_user',
  webhookPassword: 'simulated1',
};
const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export function phonepeSimulator({ origin = 'https://pay.phonepe.test', webhook = null, refundsTake = 0 } = {}) {
  const orders = new Map();
  const refunds = new Map();
  const calls = [];
  const sim = {
    orders,
    refunds,
    calls,
    /** Set to an Error (no answer) or a { status, body } to break every call whose path matches `failOn`. */
    failure: null,
    failOn: /./,

    async request(url, options = {}) {
      const { pathname } = new URL(url);
      calls.push({ url, method: options.method || 'GET', headers: options.headers, body: options.body });
      if (sim.failure && sim.failOn.test(pathname)) {
        if (sim.failure instanceof Error) throw sim.failure;
        return answer(sim.failure.status, sim.failure.body);
      }
      if (pathname.endsWith('/v1/oauth/token')) {
        const form = new URLSearchParams(options.body);
        if (form.get('client_id') !== SIMULATED_KEYS.clientId || form.get('client_secret') !== SIMULATED_KEYS.clientSecret) return answer(401, { code: 'UNAUTHORIZED' });
        return answer(200, { access_token: 'simulated-token', expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'O-Bearer' });
      }
      if (options.headers?.Authorization !== 'O-Bearer simulated-token') return answer(401, { code: 'AUTHORIZATION_FAILED' });
      const body = options.body ? JSON.parse(options.body) : {};
      if (pathname.endsWith('/checkout/v2/pay')) {
        if (orders.has(body.merchantOrderId) || body.amount < 100 || body.expireAfter < 300 || body.expireAfter > 3600) return answer(400, { code: 'BAD_REQUEST', message: 'Please check the inputs you have provided.' });
        const order = { id: body.merchantOrderId, orderId: `OMO${orders.size + 1}`, amount: body.amount, state: 'PENDING', returnUrl: body.paymentFlow.merchantUrls.redirectUrl, modes: body.paymentFlow.paymentModeConfig, details: [] };
        orders.set(order.id, order);
        return answer(200, { orderId: order.orderId, state: 'PENDING', expireAt: Date.now() + body.expireAfter * 1000, redirectUrl: `${origin}/phonepe/${order.id}` });
      }
      const status = /\/checkout\/v2\/order\/([^/]+)\/status$/.exec(pathname);
      if (status) {
        const o = orders.get(status[1]);
        return o ? answer(200, { orderId: o.orderId, state: o.state, amount: o.amount, paymentDetails: o.details, ...(o.state === 'FAILED' ? { errorCode: 'PAYMENT_ERROR' } : {}) }) : answer(400, { code: 'INVALID_MERCHANT_ORDER_ID', message: 'No entry found for given merchant order id' });
      }
      if (pathname.endsWith('/payments/v2/refund')) {
        const o = orders.get(body.originalMerchantOrderId);
        const already = [...refunds.values()].filter((r) => r.originalMerchantOrderId === o?.id && r.state !== 'FAILED').reduce((n, r) => n + r.amount, 0);
        if (o?.state !== 'COMPLETED' || body.amount + already > o.amount) return answer(400, { code: 'BAD_REQUEST', message: 'Refund is not possible.' });
        refunds.set(body.merchantRefundId, { ...body, refundId: `OMR${refunds.size + 1}`, state: 'PENDING' });
        if (refundsTake) setTimeout(() => sim.finishRefund(body.merchantRefundId), refundsTake);
        return answer(200, { refundId: `OMR${refunds.size}`, amount: body.amount, state: 'PENDING' });
      }
      const refund = /\/payments\/v2\/refund\/([^/]+)\/status$/.exec(pathname);
      if (refund) return refunds.has(refund[1]) ? answer(200, refunds.get(refund[1])) : answer(400, { code: 'BAD_REQUEST', message: 'No such refund.' });
      return answer(404, { code: 'NOT_FOUND' });
    },

    /** The customer finishes on PhonePe's page: 'COMPLETED' or 'FAILED'. */
    async pay(id, state = 'COMPLETED', { notify = true } = {}) {
      const o = orders.get(id);
      o.state = state;
      o.details = [{ transactionId: `OM${id.slice(-8)}`, paymentMode: 'UPI_INTENT', state, amount: o.amount, timestamp: Date.now() }];
      if (notify) await sim.send(state === 'COMPLETED' ? 'checkout.order.completed' : 'checkout.order.failed', { merchantOrderId: id, orderId: o.orderId, state, amount: o.amount });
    },
    async finishRefund(id, state = 'COMPLETED', { notify = true } = {}) {
      Object.assign(refunds.get(id), { state, ...(state === 'FAILED' ? { errorCode: 'REFUND_DECLINED' } : {}) });
      if (notify) await sim.send(state === 'COMPLETED' ? 'pg.refund.completed' : 'pg.refund.failed', { merchantRefundId: id, state });
    },
    send: (event, payload) =>
      webhook?.({ authorization: createHash('sha256').update(`${SIMULATED_KEYS.webhookUser}:${SIMULATED_KEYS.webhookPassword}`).digest('hex') }, { event, payload }),

    /** The page a customer sees in local development instead of PhonePe's. */
    page(id) {
      const o = orders.get(id);
      if (!o) return null;
      const button = (state, label, color) => `<button name="state" value="${state}" style="background:${color}">${label}</button>`;
      return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Simulated PhonePe</title>
<style>body{font:16px system-ui;max-width:380px;margin:12vh auto;padding:0 20px;text-align:center}button{display:block;width:100%;padding:14px;margin:12px 0;border:0;border-radius:8px;color:#fff;font:inherit;cursor:pointer}</style>
<h1>Simulated PhonePe</h1><p>Local test page. No money moves.</p><p style="font-size:32px">₹${(o.amount / 100).toFixed(2)}</p>
<form method="post">${o.state === 'PENDING' ? button('COMPLETED', 'Pay successfully', '#4a1a8c') + button('FAILED', 'Fail the payment', '#b3261e') : `<p>This payment is ${o.state.toLowerCase()}.</p>`}</form></html>`;
    },
  };
  return sim;
}

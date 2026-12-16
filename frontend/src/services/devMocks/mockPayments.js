// DEV-ONLY online payments (docs/API_CONTRACT_DRAFT.md § Payments). NO MONEY MOVES HERE.
// There is no payment gateway yet, so "paying" is a clearly labelled test step in development builds.
// The rules around it are the ones the real backend must apply:
// - a prepaid order starts as `pending_payment`: stock is reserved, but the shop can't see it, no OTP
//   exists and nobody is notified until the payment is verified on the server;
// - the app can never mark a payment as paid – only the gateway's verified result does;
// - failed payments can be retried until the payment expires; cancelled / expired payments release the
//   stock and put the items back in that shop's cart;
// - a paid order that is later cancelled or rejected gets a refund.
import * as Crypto from 'expo-crypto';

import { fail, load, ok, randomIdFor, save } from './mockAuth';
import { restoreCart } from './mockCarts';
import { INVENTORY, syncCatalog } from './mockCatalog';
import { issueOtp } from './mockDeliveryOtp';
import { notify } from './mockNotify';
import { recordStock } from './mockShop';

export const PAYMENT_TTL_MS = 10 * 60 * 1000;

const LABEL = { upi: 'UPI', card: 'Card' };
const ALL = [
  { id: 'upi', label: 'UPI', description: 'Pay with any UPI app' },
  { id: 'card', label: 'Card', description: 'Debit or credit card' },
  { id: 'cod', label: 'Cash on Delivery', description: 'Pay when it arrives' },
];
export const isPrepaid = (method) => method === 'upi' || method === 'card';

/** Methods offered for a fulfilment: pickup is UPI only; cash can be switched off by the admin. */
export function paymentMethodsFor(fulfilment, { codEnabled = true } = {}) {
  const ids = fulfilment === 'pickup' ? ['upi'] : ['upi', 'card', 'cod'];
  return ALL.filter((m) => ids.includes(m.id)).map((m) => ({ ...m, available: m.id === 'cod' ? codEnabled : true }));
}

export function newPayment(method, total) {
  if (!isPrepaid(method)) return { method: 'cod', status: 'pending', label: 'Cash on Delivery', amountDue: total, reference: null };
  return { id: randomIdFor('pay'), method, status: 'pending', label: LABEL[method], amountDue: total, reference: null, expiresAt: new Date(Date.now() + PAYMENT_TTL_MS).toISOString() };
}

/** Orders that really reached a shop (excludes ones still waiting for, or never given, a payment). */
export const realOrders = (db) => (db.orders || []).filter((o) => !o.unpaid);

export function releaseStock(db, order) {
  order.items.forEach((it) => {
    db.sold[it.storeProductId] = Math.max(0, (db.sold[it.storeProductId] || 0) - it.quantity);
    syncCatalog(db);
    const inv = INVENTORY.find((i) => i.id === it.storeProductId);
    recordStock(db, it.storeProductId, it.quantity, 'order_cancelled', { orderNumber: order.orderNumber, balance: inv?.availableQuantity });
  });
}

/** Paid online and now cancelled / rejected: the money has to go back. */
export function refundIfPaid(order) {
  if (isPrepaid(order.payment?.method) && order.payment.status === 'paid') order.payment = { ...order.payment, status: 'refund_pending', refundRequestedAt: new Date().toISOString() };
}

/** The order reaches the shop: OTP for the customer, notifications for both sides. */
export async function releaseToShop(db, order) {
  // Two separate OTPs: delivery (partner at the door) and pickup (shopkeeper at the counter).
  await issueOtp(db, order, { kind: order.fulfilment === 'pickup' ? 'pickup' : 'delivery' });
  const owner = db.users.find((u) => u.storeId === order.store.id);
  notify(db, order.userId, 'order_placed', { title: 'Order placed', body: `${order.store.name} has your order ${order.orderNumber}.`, params: { number: order.orderNumber, store: order.store.name }, data: { orderId: order.id } });
  notify(db, owner?.id, 'new_order', { title: 'New order', body: `Order ${order.orderNumber}: ${order.itemCount} items, ₹${order.total}.`, params: { number: order.orderNumber, count: order.itemCount, total: order.total }, data: { orderId: order.id } });
}

function closeUnpaid(db, order, paymentStatus) {
  order.payment = { ...order.payment, status: paymentStatus };
  order.status = 'cancelled';
  order.statusHistory.push({ status: 'cancelled', at: new Date().toISOString() });
  order.canCancel = false;
  releaseStock(db, order);
  restoreCart(db, order);
}

/** Runs before every mock request, standing in for the backend's expiry job. */
export async function expirePayments() {
  const db = await load();
  const late = (db.orders || []).filter((o) => o.status === 'pending_payment' && Date.parse(o.payment.expiresAt) <= Date.now());
  if (!late.length) return;
  syncCatalog(db);
  late.forEach((o) => closeUnpaid(db, o, 'expired'));
  await save();
}

const reference = (method) => {
  const n = Array.from(Crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${method.toUpperCase()}-${n}`;
};

function view(order) {
  const p = order.payment;
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    orderStatus: order.status,
    storeId: order.store.id,
    storeName: order.store.name,
    fulfilment: order.fulfilment,
    method: p.method,
    label: p.label,
    amount: order.total,
    status: p.status,
    reference: p.reference || null,
    secondsLeft: order.status === 'pending_payment' ? Math.max(0, Math.round((Date.parse(p.expiresAt) - Date.now()) / 1000)) : 0,
    checkoutUrl: null, // a real gateway returns its hosted payment page here
    testMode: true, // dev mock only: the app shows "no money moves" controls
  };
}

/** /orders/:id/payment… – `order` already belongs to the signed-in customer. */
export async function handlePayment(db, order, method, action, body) {
  if (!isPrepaid(order.payment?.method)) return fail(409, 'NOT_ONLINE_PAYMENT', 'This order is not paid online.');
  if (method === 'GET' && !action) return ok(view(order));
  if (method !== 'POST') return null;
  const waiting = order.status === 'pending_payment';

  if (action === 'cancel') {
    if (!waiting) return fail(409, 'PAYMENT_CLOSED', 'This payment is already finished.');
    closeUnpaid(db, order, 'cancelled');
  } else if (action === 'retry') {
    if (!waiting) return fail(409, 'PAYMENT_CLOSED', 'This payment is already finished.');
    order.payment = { ...order.payment, status: 'pending' };
  } else if (action === 'test-result') {
    // DEV MOCK ONLY – stands in for the gateway's signed webhook. Must not exist on a real backend.
    if (!waiting || order.payment.status !== 'pending') return fail(409, 'PAYMENT_CLOSED', 'This payment is already finished.');
    if (body.result === 'success') {
      const now = new Date().toISOString();
      order.payment = { ...order.payment, status: 'paid', reference: reference(order.payment.method), paidAt: now, amountDue: 0 };
      delete order.unpaid;
      order.status = 'placed';
      order.placedAt = now;
      order.canCancel = true;
      order.statusHistory.push({ status: 'placed', at: now });
      await releaseToShop(db, order);
    } else if (body.result === 'failure') {
      order.payment = { ...order.payment, status: 'failed' };
    } else return fail(400, 'VALIDATION_ERROR', 'result must be success or failure.');
  } else return null;

  await save();
  return ok(view(order));
}

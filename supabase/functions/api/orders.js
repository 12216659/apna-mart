// /checkout and /orders – placing, paying for, tracking and cancelling a customer's orders.
// Totals are always computed here; stock is locked while an order is placed; Idempotency-Key makes a
// retried request return the first order instead of creating a second one.
import {
  ACTIVE_STATUSES,
  Abort,
  CANCELLED_STATUSES,
  COMPLETED_STATUSES,
  addDays,
  distanceMetres,
  fail,
  finitePoint,
  invalid,
  invalidField,
  iso,
  istDate,
  istTime,
  istWeekday,
  json,
  newId,
  notFound,
  ok,
  paged,
  paging,
  randomHex,
  round2,
  settings,
  sqlList,
  storeKey,
  text,
} from './lib.js';
import { MAX_PER_ORDER, OUT_OF_RANGE_MESSAGE, availability, closedMessage, deliveryOption, inArea, isOpen, loadStore, openCart, presentCarts, setCartItem } from './catalog.js';
import { addressFields, loadAddresses } from './customer.js';
import { notify } from './notifications.js';
import { canRegenerate, customerView, issueOtp, otpRecord } from './otp.js';
import { requireUser } from './session.js';

const MAX_INSTRUCTIONS = 200;
const PAYMENT_TTL_MS = 10 * 60 * 1000;
const ARRIVAL_RADIUS_M = 100;
const LOCATION_STALE_MS = 2 * 60 * 1000;
export const WITH_PARTNER = ['assigned', 'picked_up', 'out_for_delivery'];
const REVIEW_WINDOW_MS = 30 * 24 * 3600 * 1000;
const DELIVERY_OTP_VISIBLE = ['placed', 'confirmed', 'preparing', 'ready', ...WITH_PARTNER];
const PICKUP_OTP_VISIBLE = ['placed', 'confirmed', 'preparing', 'ready_for_pickup'];

// ---------------------------------------------------------------- loading and presenting orders
const ORDER = `select o.*, o.total::float8 as total, o.cash_collected::float8 as cash_collected, st.latitude as store_latitude, st.longitude as store_longitude, st.owner_id as store_owner_id,
  (select json_agg(json_build_object('status', h.status, 'at', h.created_at) order by h.id) from app.order_status_history h where h.order_id = o.id) as history,
  (select json_agg(json_build_object('productId', i.product_id, 'storeProductId', i.store_product_id, 'name', i.name, 'unitLabel', i.unit_label, 'imageUrl', i.image_url,
     'price', i.price, 'quantity', i.quantity, 'lineTotal', i.price * i.quantity) order by i.line_no) from app.order_items i where i.order_id = o.id) as items,
  (select r.rating from app.reviews r where r.order_id = o.id) as rating
  from app.orders o join app.stores st on st.id = o.store_id`;

/** `where` is our own SQL ($1… in `values`). `lock` holds the row until the transaction ends. */
export const loadOrder = (db, where, values, { lock = false } = {}) => db.one(`${ORDER} where ${where} ${lock ? 'for update of o' : ''}`, values);

export const isPrepaid = (method) => method === 'upi' || method === 'card';
export const cashDue = (o) => (o.payment.status === 'paid' ? 0 : o.payment.amountDue ?? o.total);
/** Partner details others may see (no ids, no live position). */
const deliveryView = (o) => (o.partner_id ? { partnerName: o.partner_name, assignedAt: iso(o.assigned_at), pickedUpAt: iso(o.picked_up_at), deliveredAt: iso(o.delivered_at) } : null);

const canReview = (o) => COMPLETED_STATUSES.includes(o.status) && Date.now() - new Date(o.completed_at).getTime() < REVIEW_WINDOW_MS;

export const orderView = (o) => ({
  id: o.id,
  orderNumber: o.order_number,
  status: o.status,
  statusHistory: (o.history || []).map((h) => ({ status: h.status, at: iso(h.at) })),
  fulfilment: o.fulfilment,
  store: { id: String(o.store_id), name: o.store_name, address: o.store_address, latitude: o.store_latitude, longitude: o.store_longitude },
  items: o.items || [],
  itemCount: o.item_count,
  priceLines: o.price_lines,
  total: o.total,
  payment: o.payment,
  address: o.address,
  pickup: o.pickup,
  pickupSlot: o.pickup_slot,
  instructions: o.instructions,
  placedAt: iso(o.placed_at),
  completedAt: iso(o.completed_at),
  canCancel: o.status === 'placed',
  cancelReason: o.cancel_reason,
  cancelledBy: o.cancelled_by,
  rejectReason: o.reject_reason,
  arrivedAt: iso(o.arrived_at),
  pickupVerifiedAt: iso(o.pickup_verified_at),
  delivery: deliveryView(o),
  rating: o.rating ?? null,
  canReview: canReview(o),
});

export const orderSummary = (o) => ({
  id: o.id,
  orderNumber: o.order_number,
  storeName: o.store_name,
  placedAt: iso(o.placed_at),
  itemCount: o.item_count,
  total: Number(o.total),
  status: o.status,
  fulfilment: o.fulfilment,
  paymentStatusLabel: o.payment.label,
  storeId: String(o.store_id),
  pickupSlot: o.pickup_slot,
  pickupVerified: Boolean(o.pickup_verified_at),
});

// ---------------------------------------------------------------- changing orders
/** Moves an order to `status`, records it in the history and sets `sets` (our own column names). */
export async function advance(db, o, status, sets = {}) {
  const cols = Object.keys(sets);
  const casts = { payment: '::text::jsonb', last_location: '::text::jsonb' };
  await db.q(`update app.orders set status = $2 ${cols.map((k, i) => `, ${k} = $${i + 3}${casts[k] || ''}`).join('')} where id = $1`, [o.id, status, ...cols.map((k) => (casts[k] && sets[k] != null ? json(sets[k]) : sets[k]))]);
  await db.q('insert into app.order_status_history (order_id, status) values ($1, $2)', [o.id, status]);
  const next = await loadOrder(db, 'o.id = $1', [o.id]);
  for (const id of [next.user_id, next.store_owner_id, next.partner_id, o.partner_id]) if (id) db.touched?.add(id);
  return next;
}

async function releaseStock(db, o) {
  // Same order everywhere (by id), so two requests can never wait for each other's rows.
  for (const it of [...o.items].sort((a, b) => (a.storeProductId < b.storeProductId ? -1 : 1))) {
    await db.q(
      `with s as (update app.store_products set stock = stock + $2 where id = $1 returning id, stock)
       insert into app.stock_history (store_product_id, change, reason, order_number, balance) select id, $2, 'order_cancelled', $3, stock from s`,
      [it.storeProductId, it.quantity, o.order_number]
    );
  }
}

/** Cancels or rejects an order: stock goes back, codes stop working and a paid order is marked for refund. */
export async function closeOrder(db, o, status, { reason = null, by = null } = {}) {
  const payment = isPrepaid(o.payment.method) && o.payment.status === 'paid' ? { ...o.payment, status: 'refund_pending', refundRequestedAt: new Date().toISOString() } : o.payment;
  if (payment.status === 'refund_pending') await db.q("update app.payment_attempts set refund_status = 'requested', refund_requested_at = now() where order_id = $1 and status = 'paid' and refund_status is null", [o.id]);
  await db.q('delete from app.order_otps where order_id = $1', [o.id]);
  await releaseStock(db, o);
  return advance(db, o, status, { payment, ...(status === 'rejected' ? { reject_reason: reason } : { cancel_reason: reason, cancelled_by: by }) });
}

/** The order reaches the shop: an OTP for the customer and a notification for both sides. */
async function releaseToShop(c, o) {
  await issueOtp(c, o, o.fulfilment === 'pickup' ? 'pickup' : 'delivery');
  const data = { orderId: o.id };
  await notify(c.db, o.user_id, 'order_placed', { title: 'Order placed', body: `${o.store_name} has your order ${o.order_number}.`, params: { number: o.order_number, store: o.store_name }, data });
  await notify(c.db, o.store_owner_id, 'new_order', { title: 'New order', body: `Order ${o.order_number}: ${o.item_count} items, ₹${o.total}.`, params: { number: o.order_number, count: o.item_count, total: o.total }, data });
}

// ---------------------------------------------------------------- payments
// A prepaid order waits as `pending_payment` and the shop never sees it until the payment is verified on the
// server. payments.js talks to the gateway (PhonePe); without one, only the `test_payments` development
// switch can confirm a payment.
const METHODS = [
  { id: 'upi', label: 'UPI', description: 'Pay with any UPI app' },
  { id: 'card', label: 'Card', description: 'Debit or credit card' },
  { id: 'cod', label: 'Cash on Delivery', description: 'Pay when it arrives' },
];
/** Pickup is UPI only. Online methods stay unavailable until payments can really be confirmed. */
const paymentMethods = (fulfilment, s) => METHODS.filter((m) => fulfilment !== 'pickup' || m.id === 'upi').map((m) => ({ ...m, available: m.id === 'cod' ? s.codEnabled : s.testPayments || s.onlinePayments }));
/** Platform settings, and whether a payment gateway is connected. */
const orderSettings = async (c) => ({ ...(await settings(c.db)), onlinePayments: Boolean(c.gateway) });

const newPayment = (method, total) =>
  isPrepaid(method)
    ? { id: newId('pay'), method, status: 'pending', label: METHODS.find((m) => m.id === method).label, amountDue: total, reference: null, expiresAt: new Date(Date.now() + PAYMENT_TTL_MS).toISOString() }
    : { method: 'cod', status: 'pending', label: 'Cash on Delivery', amountDue: total, reference: null };

/** Payment cancelled or too late: the stock is released and the items go back into that shop's cart. */
async function closeUnpaid(db, o, paymentStatus) {
  const closed = await closeOrder(db, { ...o, payment: { ...o.payment, status: paymentStatus } }, 'cancelled');
  await openCart(db, o.user_id, await loadStore(db, o.store_id), o.fulfilment);
  for (const it of o.items) {
    await db.q(
      `insert into app.cart_items as i (user_id, store_id, store_product_id, quantity) values ($1, $2, $3, $4)
       on conflict (user_id, store_id, store_product_id) do update set quantity = greatest(i.quantity, excluded.quantity)`,
      [o.user_id, o.store_id, it.storeProductId, it.quantity]
    );
  }
  return closed;
}

/** Too late to pay. While the gateway hasn't said how an open payment ended, the order waits up to half an hour more. */
const LATE = `o.status = 'pending_payment' and o.payment_expires_at <= now()
  and (o.payment_expires_at <= now() - interval '30 minutes' or not exists (select 1 from app.payment_attempts a where a.order_id = o.id and a.status = 'pending'))`;

/** Closes orders whose payment window has passed. Runs before order, cart and shop requests. */
export async function expirePayments(db) {
  if (!(await db.one(`select 1 as x from app.orders o where ${LATE} limit 1`))) return;
  await db.tx(async (tx) => {
    const late = await tx.q(`select o.id from app.orders o where ${LATE} order by o.id limit 50 for update of o skip locked`);
    for (const { id } of late) await closeUnpaid(tx, await loadOrder(tx, 'o.id = $1', [id]), 'expired');
  });
}

export async function setPayment(db, o, payment) {
  await db.q('update app.orders set payment = $2::text::jsonb where id = $1', [o.id, json(payment)]);
  db.touched?.add(o.user_id);
  return { ...o, payment };
}

/** The payment is verified: the order is placed and the shop gets it. `c` needs only db, config and log. */
export async function confirmPayment(c, o, reference) {
  const now = new Date().toISOString();
  const placed = await advance(c.db, o, 'placed', { payment: { ...o.payment, status: 'paid', reference, paidAt: now, amountDue: 0 }, unpaid: false, placed_at: now });
  await releaseToShop(c, placed);
  return placed;
}

export const paymentView = async (db, o, { gateway = null, testMode = false }) => ({
  orderId: o.id,
  orderNumber: o.order_number,
  orderStatus: o.status,
  storeId: o.store_id,
  storeName: o.store_name,
  fulfilment: o.fulfilment,
  method: o.payment.method,
  label: o.payment.label,
  amount: o.total,
  status: o.payment.status,
  reference: o.payment.reference || null,
  secondsLeft: o.status === 'pending_payment' ? Math.max(0, Math.round((Date.parse(o.payment.expiresAt) - Date.now()) / 1000)) : 0,
  gateway: gateway?.name ?? null, // null: online payment is not connected
  sandbox: Boolean(gateway?.sandbox), // the gateway's test mode: no money moves
  /** The gateway's payment page, while one is open (POST …/payment/start opens it). */
  checkoutUrl: gateway && o.status === 'pending_payment' ? ((await db.one("select checkout_url from app.payment_attempts where order_id = $1 and status = 'pending' and expires_at > now()", [o.id]))?.checkout_url ?? null) : null,
  testMode,
});

async function handlePayment(c, o, action) {
  const { db, method, body } = c;
  if (!isPrepaid(o.payment.method)) return fail(409, 'NOT_ONLINE_PAYMENT', 'This order is not paid online.');
  const testPayments = !c.gateway && (await settings(db)).testPayments;
  const show = async (x) => ok(await paymentView(db, x, { gateway: c.gateway, testMode: testPayments }));
  if (method === 'GET' && !action) return show(o);
  if (method !== 'POST' || !action) return null;
  const finished = () => fail(409, 'PAYMENT_CLOSED', 'This payment is already finished.');
  if (action === 'test-result' && !testPayments) return notFound('Test payments are switched off.');
  if (o.status !== 'pending_payment') return finished();

  if (action === 'cancel') return show(await closeUnpaid(db, o, 'cancelled'));
  if (action === 'retry') return show(await setPayment(db, o, { ...o.payment, status: 'pending' }));
  if (action !== 'test-result') return null;
  // Stands in for the gateway's signed webhook (development only).
  if (o.payment.status !== 'pending') return finished();
  if (body.result === 'failure') return show(await setPayment(db, o, { ...o.payment, status: 'failed' }));
  if (body.result !== 'success') return fail(400, 'VALIDATION_ERROR', 'result must be success or failure.');
  return show(await confirmPayment(c, o, `${o.payment.method.toUpperCase()}-${randomHex(6).toUpperCase()}`));
}

// ---------------------------------------------------------------- pickup slots and travel estimates
const SLOT_MS = 30 * 60 * 1000;
const PREPARE_MS = 20 * 60 * 1000; // the shop needs this long before the first slot
const MAX_SLOTS = 12;

/** Bookable half-hours on the next day the shop is open (today if any are left), in India time. */
export function pickupSlots(hours, now = Date.now()) {
  for (let ahead = 0; ahead < 7; ahead += 1) {
    const day = addDays(istDate(now), ahead);
    const h = (hours || []).find((x) => x.day === istWeekday(day));
    if (!h || h.closed) continue;
    const close = istTime(day, h.close).getTime();
    const slots = [];
    for (let at = Math.ceil(Math.max(istTime(day, h.open).getTime(), now + PREPARE_MS) / SLOT_MS) * SLOT_MS; at + SLOT_MS <= close && slots.length < MAX_SLOTS; at += SLOT_MS) {
      slots.push({ startsAt: new Date(at).toISOString(), endsAt: new Date(at + SLOT_MS).toISOString() });
    }
    if (slots.length) return slots;
  }
  return [];
}

const travelMinutes = (road, mode) => Math.max(1, Math.ceil(road / (mode === 'walk' ? 75 : 300)));
/** ESTIMATE from straight-line distance (× 1.3 for streets): walking up to 1.5 km, else a two-wheeler. */
function estimateTravel(from, to) {
  const direct = distanceMetres(from, to);
  const mode = direct * 1.3 <= 1500 ? 'walk' : 'ride';
  return { distanceMetres: Math.round(direct), minutes: travelMinutes(direct * 1.3, mode), mode, isEstimate: true };
}
const rideMinutes = (points) => travelMinutes(points.slice(1).reduce((sum, p, i) => sum + distanceMetres(points[i], p) * 1.3, 0), 'ride');

// ---------------------------------------------------------------- checkout
/** Everything the checkout screen needs, from the server's cart of ONE shop. Null when it is empty. */
async function buildPreview(db, user, { storeId, fulfilment, addressId, latitude, longitude }, config) {
  const cart = (await presentCarts(db, user.id, storeKey(storeId))).shops[0];
  if (!cart) return null;
  const here = finitePoint({ latitude, longitude }) ? { latitude, longitude } : null;
  const s = await loadStore(db, cart.store.id, here);
  const options = { delivery: deliveryOption(s), pickup: { available: s.pickup_available, instructions: s.pickup_instructions } };
  const method = options[fulfilment]?.available ? fulfilment : cart.fulfilment;
  const blockers = [];
  const block = (code, message, details) => blockers.push({ code, message, ...(details ? { details } : {}) });

  const addresses = (await loadAddresses(db, user.id)).map((a) => {
    const d = distanceMetres(a, s);
    const eligible = d <= s.radius_metres;
    return { ...addressFields(a), isDefault: a.is_default, distanceMetres: Math.round(d), eligible, reason: eligible ? null : `Outside ${s.name}'s service area.` };
  });
  const address = method === 'delivery' ? addresses.find((a) => a.id === addressId) || null : null;
  const items = cart.items.map((it) => ({ ...it, issue: it.availableQuantity <= 0 ? 'OUT_OF_STOCK' : it.quantity > it.availableQuantity ? 'QUANTITY_UNAVAILABLE' : null }));

  if (!s.is_live) block('STORE_UNAVAILABLE', 'This store is not taking orders on Apna Mart right now.');
  // A store's range can shrink after items were added, so it is checked again here and on placement.
  if (here && !inArea(s)) block('STORE_OUT_OF_RANGE', OUT_OF_RANGE_MESSAGE, { distanceMetres: Math.round(s.distance), serviceRadiusMetres: s.radius_metres });
  if (s.is_live && !isOpen(s)) block('STORE_CLOSED', closedMessage(s), { availability: s.availability });
  if (items.some((i) => i.issue)) block('ITEM_UNAVAILABLE', 'Some items are no longer available in this quantity. Update your cart to continue.');
  const shortBy = round2(s.min_order_amount - cart.subtotal);
  if (shortBy > 0) block('BELOW_MINIMUM', `Minimum order is ₹${s.min_order_amount}. Add ₹${shortBy} more.`, { minOrderAmount: s.min_order_amount, shortBy });
  if (method === 'delivery' && !address) block('ADDRESS_REQUIRED', 'Choose a delivery address.');
  if (address && !address.eligible) block('ADDRESS_OUT_OF_RANGE', "This address is outside the store's service area.", { distanceMetres: address.distanceMetres, serviceRadiusMetres: s.radius_metres });

  const deliveryFee = method === 'delivery' ? s.delivery_fee : 0;
  const priceLines = [{ key: 'subtotal', amount: cart.subtotal }];
  if (method === 'delivery') priceLines.push({ key: 'deliveryFee', amount: deliveryFee, label: deliveryFee ? null : 'Delivery fee (free)' });

  return {
    empty: false,
    cartId: cart.id,
    store: { id: String(s.id), name: s.name, isOpen: isOpen(s), availability: availability(s), address: s.address, minOrderAmount: s.min_order_amount, serviceRadiusMetres: s.radius_metres },
    fulfilment: method,
    fulfilmentOptions: { delivery: { available: options.delivery.available, feeLabel: options.delivery.feeLabel, description: options.delivery.description }, pickup: options.pickup },
    items,
    itemCount: cart.itemCount,
    addresses,
    address,
    pickup:
      method === 'pickup'
        ? { storeAddress: s.address, instructions: s.pickup_instructions, latitude: s.latitude, longitude: s.longitude, slots: pickupSlots(s.hours), travel: here ? estimateTravel(here, s) : null }
        : null,
    paymentMethods: paymentMethods(method, config),
    priceLines,
    total: round2(cart.subtotal + deliveryFee),
    couponsSupported: false,
    canPlace: blockers.length === 0,
    blockers,
  };
}

async function placeOrder(c, user) {
  const { db, body } = c;
  const key = text(c.headers['idempotency-key']).slice(0, 200);
  if (!key) return fail(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required.');
  const request = {
    storeId: text(body.storeId),
    pickupSlot: body.pickupSlot || null,
    fulfilment: body.fulfilment ?? null,
    addressId: body.addressId || null,
    paymentMethod: body.paymentMethod ?? null,
    instructions: text(body.instructions),
    expectedTotal: body.expectedTotal ?? null,
  };
  await db.q('select pg_advisory_xact_lock(hashtext($1))', [`order:${user.id}`]); // one placement at a time per customer
  const seen = await db.one('select request, order_id from app.idempotency_keys where user_id = $1 and key = $2', [user.id, key]);
  if (seen) {
    if (Object.keys(request).some((k) => request[k] !== seen.request[k])) return fail(422, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different order.');
    return ok(orderView(await loadOrder(db, 'o.id = $1', [seen.order_id])), 200, { meta: { replayed: true } });
  }

  const config = await orderSettings(c);
  const e = {};
  if (!['delivery', 'pickup'].includes(request.fulfilment)) e.fulfilment = 'Choose delivery or pickup.';
  if (!(await db.one('select 1 as x from app.stores where id = $1', [storeKey(request.storeId)]))) e.storeId = 'Choose which store to check out.';
  const payWith = paymentMethods(request.fulfilment, config).find((m) => m.id === request.paymentMethod);
  if (!payWith) e.paymentMethod = request.fulfilment === 'pickup' ? 'Pickup orders are paid by UPI only.' : 'Choose a payment method.';
  else if (!payWith.available) e.paymentMethod = payWith.id === 'cod' ? 'Cash on Delivery is turned off right now.' : 'Online payment is not available right now.';
  if (request.instructions.length > MAX_INSTRUCTIONS) e.instructions = `Keep instructions under ${MAX_INSTRUCTIONS} characters.`;
  if (Object.keys(e).length) return invalid(e);

  // Hold the stock rows until the order is saved, so two customers can't both buy the last one.
  await db.q(
    `select sp.id from app.store_products sp where sp.id in (select store_product_id from app.cart_items where user_id = $1 and store_id = $2) order by sp.id for update`,
    [user.id, storeKey(request.storeId)]
  );
  const preview = await buildPreview(db, user, { ...request, latitude: body.latitude, longitude: body.longitude }, config);
  if (!preview) return fail(409, 'CART_EMPTY', 'Your cart is empty.');
  if (preview.fulfilment !== request.fulfilment) return fail(400, 'VALIDATION_ERROR', 'This store does not offer that option.');
  if (!preview.canPlace) return fail(409, preview.blockers[0].code, preview.blockers[0].message, { details: { blockers: preview.blockers } });
  const slot = preview.pickup?.slots.find((x) => x.startsAt === request.pickupSlot) ?? null;
  if (preview.pickup && !request.pickupSlot) return fail(400, 'PICKUP_SLOT_REQUIRED', 'Choose a pickup time.', { fieldErrors: { pickupSlot: 'Choose a pickup time.' } });
  if (preview.pickup && !slot) return fail(409, 'PICKUP_SLOT_UNAVAILABLE', 'That pickup time is no longer available. Choose another one.');
  if (Number(request.expectedTotal) !== preview.total) return fail(409, 'PRICE_CHANGED', 'Prices in your cart have changed. Please review the new total.', { details: { total: preview.total } });

  const id = newId('ord');
  const prepaid = isPrepaid(request.paymentMethod);
  const payment = newPayment(request.paymentMethod, preview.total);
  const { address, pickup } = preview;
  const snapshot = address && Object.fromEntries(Object.entries(address).filter(([k]) => !['isDefault', 'eligible', 'reason'].includes(k)));
  const { order_number: number } = await db.one(
    `insert into app.orders (id, order_number, user_id, store_id, status, fulfilment, unpaid, store_name, store_address, item_count, total, price_lines, payment, payment_expires_at, address, pickup, pickup_slot, instructions)
     values ($1, 'AM' || nextval('app.order_number_seq'), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text::jsonb, $12::text::jsonb, $13, $14::text::jsonb, $15::text::jsonb, $16::text::jsonb, $17) returning order_number`,
    [
      id,
      user.id,
      preview.store.id,
      prepaid ? 'pending_payment' : 'placed',
      preview.fulfilment,
      prepaid,
      preview.store.name,
      preview.store.address,
      preview.itemCount,
      preview.total,
      json(preview.priceLines),
      json(payment),
      payment.expiresAt ?? null,
      snapshot ? json(snapshot) : null,
      pickup ? json({ storeAddress: pickup.storeAddress, instructions: pickup.instructions }) : null,
      slot ? json(slot) : null,
      request.instructions || null,
    ]
  );
  await db.q('insert into app.order_status_history (order_id, status) values ($1, $2)', [id, prepaid ? 'pending_payment' : 'placed']);
  for (const [i, it] of preview.items.entries()) {
    await db.q('insert into app.order_items (order_id, line_no, store_product_id, product_id, name, unit_label, image_url, price, quantity) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [id, i + 1, it.storeProductId, it.productId, it.name, it.unitLabel, it.imageUrl, it.price, it.quantity]);
    await db.q(
      `with s as (update app.store_products set stock = stock - $2 where id = $1 returning id, stock)
       insert into app.stock_history (store_product_id, change, reason, order_number, balance) select id, -$2::int, 'order', $3, stock from s`,
      [it.storeProductId, it.quantity, number]
    );
  }
  await db.q('delete from app.carts where user_id = $1 and store_id = $2', [user.id, preview.store.id]); // other shops' carts stay
  await db.q('insert into app.idempotency_keys (user_id, key, request, order_id) values ($1, $2, $3::text::jsonb, $4)', [user.id, key, json(request), id]);
  const order = await loadOrder(db, 'o.id = $1', [id]);
  if (!prepaid) await releaseToShop(c, order); // prepaid orders wait for the payment
  return ok(orderView(order), 201);
}

/** Puts a past order's items into that shop's cart at today's prices; anything gone or short is reported. */
async function reorder(db, user, o) {
  const s = await loadStore(db, o.store_id);
  if (!s.is_live) return fail(409, 'STORE_UNAVAILABLE', 'This store is not taking orders on Apna Mart right now.');
  if (!isOpen(s)) return fail(409, 'STORE_CLOSED', closedMessage(s), { details: { availability: s.availability } });
  const added = [];
  const unavailable = [];
  for (const it of o.items) {
    const l = await db.one(
      `select l.stock, coalesce(i.quantity, 0) as in_cart from app.listings l left join app.cart_items i on i.store_product_id = l.id and i.user_id = $2 where l.id = $1 and l.is_sellable`,
      [it.storeProductId, user.id]
    );
    const quantity = l ? Math.min(Math.max(l.in_cart, it.quantity), l.stock, MAX_PER_ORDER) : 0;
    if (quantity <= 0) unavailable.push({ productId: it.productId, name: it.name });
    else {
      await openCart(db, user.id, s, o.fulfilment);
      await setCartItem(db, user.id, s.id, it.storeProductId, quantity);
      added.push({ productId: it.productId, name: it.name, quantity, reduced: quantity < it.quantity });
    }
  }
  if (!added.length) return fail(409, 'NOTHING_AVAILABLE', 'None of these items are available at this store right now.', { details: { unavailable } });
  return ok({ storeId: String(s.id), added, unavailable, cart: await presentCarts(db, user.id) });
}

// ---------------------------------------------------------------- tracking
async function tracking(db, o) {
  const s = await db.one('select s.*, u.phone as owner_phone from app.stores s left join app.users u on u.id = s.owner_id where s.id = $1', [o.store_id]);
  const partner = o.partner_id ? await db.one('select u.phone, p.online, p.vehicle_type from app.users u left join app.partners p on p.user_id = u.id where u.id = $1', [o.partner_id]) : null;
  const live = WITH_PARTNER.includes(o.status);
  const last = live ? o.last_location : null;
  const stale = last ? Date.now() - Date.parse(last.at) > LOCATION_STALE_MS : null;
  let eta = null; // estimate from distance; there is no routing provider yet
  if (last && !stale && o.address) eta = rideMinutes(o.status === 'assigned' ? [last, s, o.address] : [last, o.address]);
  return {
    orderId: o.id,
    orderNumber: o.order_number,
    status: o.status,
    fulfilment: o.fulfilment,
    pickupVerified: Boolean(o.pickup_verified_at),
    statusHistory: orderView(o).statusHistory,
    store: { name: o.store_name, address: o.store_address, latitude: s.latitude, longitude: s.longitude, phone: ['pending_payment', ...ACTIVE_STATUSES].includes(o.status) ? s.phone || s.owner_phone || null : null },
    destination: o.fulfilment === 'delivery' && o.address ? { latitude: o.address.latitude, longitude: o.address.longitude, label: [o.address.house, o.address.area].filter(Boolean).join(', ') } : null,
    partner: partner
      ? {
          name: o.partner_name,
          vehicleType: partner.vehicle_type ?? null,
          online: Boolean(partner.online),
          location: last ? { latitude: last.latitude, longitude: last.longitude, at: last.at } : null,
          locationStale: stale,
          phone: live ? partner.phone : null,
        }
      : null,
    etaMinutes: eta,
    pickupSlot: o.pickup_slot,
    arrivedAt: iso(o.arrived_at),
    pollAfterSeconds: live ? 10 : 30,
    updatedAt: new Date().toISOString(),
  };
}

/** Pickup: only the arrival time is kept, never the customer's position. */
async function arrival(c, o) {
  const { db, body } = c;
  if (!PICKUP_OTP_VISIBLE.includes(o.status) || o.fulfilment !== 'pickup') return fail(409, 'NOT_TRACKABLE', 'This order is not waiting for pickup.');
  if (!finitePoint(body)) return fail(400, 'VALIDATION_ERROR', 'latitude and longitude are required.');
  const store = { latitude: o.store_latitude, longitude: o.store_longitude };
  const arrived = distanceMetres(body, store) <= ARRIVAL_RADIUS_M;
  let notifiedAt = iso(o.arrived_at);
  if (arrived && !notifiedAt) {
    notifiedAt = new Date().toISOString();
    await db.q('update app.orders set arrived_at = $2 where id = $1', [o.id, notifiedAt]);
    await notify(db, o.store_owner_id, 'customer_arrived', { title: 'Customer has arrived', body: `The customer for order ${o.order_number} is at your store.`, params: { number: o.order_number }, data: { orderId: o.id } });
  }
  return ok({ travel: estimateTravel(body, store), arrived, shopNotifiedAt: notifiedAt });
}

/** The customer's own code (delivery or pickup), and asking for a new one. */
async function orderOtp(c, o, kind, regenerate) {
  const { db } = c;
  const visible = (kind === 'pickup' ? PICKUP_OTP_VISIBLE : DELIVERY_OTP_VISIBLE).includes(o.status);
  const none = () => fail(409, 'OTP_NOT_AVAILABLE', `There is no ${kind} OTP for this order.`);
  if (kind === 'pickup' && o.fulfilment !== 'pickup') return fail(409, 'NOT_PICKUP_ORDER', 'This is a delivery order. Use the delivery OTP instead.');
  const rec = o.fulfilment === kind ? await otpRecord(db, o.id, kind, { lock: regenerate }) : null;
  if (!rec || (!visible && (kind === 'delivery' || regenerate))) return none();
  if (!regenerate) return ok(await customerView(c, rec)); // pickup: also after use → { verified: true, code: null }
  const can = canRegenerate(rec);
  if (!can.ok) {
    const msg = can.code === 'OTP_REGEN_TOO_SOON' ? `Please wait ${can.retryAfterSeconds} s before asking for a new OTP.` : 'You can’t get another OTP for this order. Please contact support.';
    return fail(can.code === 'OTP_NOT_AVAILABLE' ? 409 : 429, can.code, msg, { details: { retryAfterSeconds: can.retryAfterSeconds ?? null } });
  }
  await issueOtp(c, o, kind, rec.regenerations + 1);
  return ok(await customerView(c, await otpRecord(db, o.id, kind)));
}

async function cancelByCustomer(c, o) {
  if (o.status !== 'placed') return fail(409, 'CANNOT_CANCEL', 'The store has already started on this order, so it can’t be cancelled in the app. Please contact support.');
  const reason = text(c.body.reason);
  if (reason.length < 3 || reason.length > 200) return invalidField('reason', 'Tell us why (3–200 characters).');
  const closed = await closeOrder(c.db, o, 'cancelled', { reason, by: 'customer' });
  await notify(c.db, o.store_owner_id, 'order_cancelled_by_customer', { title: 'Order cancelled', body: `The customer cancelled order ${o.order_number}.`, params: { number: o.order_number }, data: { orderId: o.id } });
  return ok(orderView(closed));
}

/** One rating per finished order, for its store. It can be changed while the window is open. */
async function review(c, o) {
  const { db, body } = c;
  if (!COMPLETED_STATUSES.includes(o.status)) return fail(409, 'ORDER_NOT_COMPLETED', 'You can rate the store once you have your order.');
  if (!canReview(o)) return fail(409, 'REVIEW_CLOSED', 'It is too late to rate this order.');
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) return invalidField('rating', 'Choose 1 to 5 stars.');
  await db.q(
    `insert into app.reviews (order_id, store_id, user_id, rating) values ($1, $2, $3, $4)
     on conflict (order_id) do update set rating = excluded.rating, updated_at = now()`,
    [o.id, o.store_id, o.user_id, body.rating]
  );
  return ok(orderView(await loadOrder(db, 'o.id = $1', [o.id])));
}

// ---------------------------------------------------------------- routes
const GROUPS = {
  active: ['pending_payment', ...ACTIVE_STATUSES],
  completed: COMPLETED_STATUSES,
  cancelled: CANCELLED_STATUSES,
  previous: [...COMPLETED_STATUSES, ...CANCELLED_STATUSES],
};

export async function handleOrders(c) {
  const { db, method, path, body, query } = c;
  if (!/^\/(checkout|orders)(\/|$)/.test(path)) return null;
  const user = await requireUser(c);

  if (method === 'POST' && path === '/checkout/preview') {
    const preview = await buildPreview(db, user, body, await orderSettings(c));
    return preview ? ok(preview) : fail(409, 'CART_EMPTY', 'Your cart is empty.');
  }
  if (method === 'GET' && path === '/checkout/payment-methods') return ok(paymentMethods(query.fulfilment, await orderSettings(c)));
  if (method === 'POST' && path === '/orders') {
    if (user.role !== 'customer') throw new Abort(fail(403, 'FORBIDDEN', 'Only customers can place orders.'));
    return placeOrder(c, user);
  }
  if (method === 'GET' && path === '/orders') {
    const page = paging(query);
    const group = GROUPS[query.status];
    const rows = await db.q(
      `select *, count(*) over () as total_rows from app.orders where user_id = $1 ${group ? `and status in (${sqlList(group)})` : ''} order by placed_at desc, id desc limit ${page.pageSize} offset ${page.offset}`,
      [user.id]
    );
    return ok(paged(rows, page, orderSummary));
  }

  const m = /^\/orders\/([^/]+)(?:\/(tracking|delivery-otp|pickup-otp|cancel|arrival|reorder|review|payment)(?:\/(regenerate|cancel|retry|test-result))?)?$/.exec(path);
  if (!m) return null;
  const [, id, what, sub] = m;
  const o = await loadOrder(db, 'o.id = $1 and o.user_id = $2', [decodeURIComponent(id), user.id], { lock: method === 'POST' });
  if (!o) return notFound('Order not found.');
  if (what === 'payment') return handlePayment(c, o, sub);
  if (what === 'delivery-otp' || what === 'pickup-otp') {
    if (method !== (sub ? 'POST' : 'GET') || (sub && sub !== 'regenerate')) return null;
    return orderOtp(c, o, what === 'pickup-otp' ? 'pickup' : 'delivery', Boolean(sub));
  }
  if (sub) return null;
  if (method === 'GET' && !what) return ok(orderView(o));
  if (method === 'GET' && what === 'tracking') return ok(await tracking(db, o));
  if (method === 'POST' && what === 'arrival') return arrival(c, o);
  if (method === 'POST' && what === 'review') return review(c, o);
  if (method === 'POST' && what === 'reorder') return reorder(db, user, o);
  if (method === 'POST' && what === 'cancel') return cancelByCustomer(c, o);
  return null;
}

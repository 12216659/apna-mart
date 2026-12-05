// DEV-ONLY fake /checkout and /orders endpoints (docs/API_CONTRACT_DRAFT.md, F6).
// Applies the rules the real backend must apply: totals computed server-side, delivery address
// inside the store's own service radius, store open, stock re-checked at placement, minimum order, and
// Idempotency-Key on POST /orders so a retried request never creates a second order.
import { fail, load, ok, randomIdFor, save, userFromAuth } from './mockAuth';
import { notify } from './mockNotify';
import { distanceMetres, serves } from './mockGeo';
import { INVENTORY, OUT_OF_RANGE_MESSAGE, STORE, closedMessage, platformSettings, presentCart, syncCatalog } from './mockCatalog';
import { recordStock } from './mockShop';
import { canRegenerate, customerView, issueOtp, otpRecord } from './mockDeliveryOtp';

const MAX_INSTRUCTIONS = 200;
const PAYMENT_METHODS = [{ id: 'cod', label: 'Cash on Delivery', description: 'Pay in cash when you receive your order.', available: true }];
const ACTIVE = ['placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery'];
const COMPLETED = ['delivered', 'collected'];
const CANCELLED = ['cancelled', 'rejected'];

const codLabel = (fulfilment) => (fulfilment === 'pickup' ? 'Cash on Pickup' : 'Cash on Delivery');

function addressSnapshot(a) {
  const { userId: _u, serviceability: _s, isDefault: _d, ...rest } = a;
  return rest;
}

/** Everything the checkout screen needs, computed from the server cart. */
function buildPreview(db, user, { fulfilment, addressId, latitude, longitude }) {
  const raw = db.carts?.[user.id];
  const cart = presentCart(raw);
  if (!cart.items.length) return { empty: true };
  const s = STORE[raw.storeId];
  const method = ['delivery', 'pickup'].includes(fulfilment) && s[fulfilment].available ? fulfilment : cart.fulfilment;
  const blockers = [];

  const addresses = db.addresses
    .filter((a) => a.userId === user.id)
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    .map((a) => {
      const d = Math.round(distanceMetres(a, s));
      const eligible = serves(s, a);
      return { ...addressSnapshot(a), isDefault: a.isDefault, distanceMetres: d, eligible, reason: eligible ? null : `Outside ${s.name}'s service area.` };
    });
  const address = method === 'delivery' ? addresses.find((a) => a.id === addressId) || null : null;

  const items = cart.items.map((it) => {
    const issue = it.availableQuantity <= 0 ? 'OUT_OF_STOCK' : it.quantity > it.availableQuantity ? 'QUANTITY_UNAVAILABLE' : null;
    return { ...it, issue };
  });

  // The shopping location the customer is browsing from (sent by the app). A store's range can
  // shrink after items were added, so it is re-checked here and again when the order is placed.
  const here = Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
  if (s.isActive === false) blockers.push({ code: 'STORE_UNAVAILABLE', message: 'This store is not taking orders on Apna Mart right now.' });
  if (here && !serves(s, here)) blockers.push({ code: 'STORE_OUT_OF_RANGE', message: OUT_OF_RANGE_MESSAGE, details: { distanceMetres: Math.round(distanceMetres(here, s)), serviceRadiusMetres: s.radiusMetres } });
  if (!s.isOpen) blockers.push({ code: 'STORE_CLOSED', message: closedMessage(s), details: { availability: s.availability } });
  if (items.some((i) => i.issue)) blockers.push({ code: 'ITEM_UNAVAILABLE', message: 'Some items are no longer available in this quantity. Update your cart to continue.' });
  if (cart.subtotal < s.minOrderAmount) {
    blockers.push({ code: 'BELOW_MINIMUM', message: `Minimum order is ₹${s.minOrderAmount}. Add ₹${s.minOrderAmount - cart.subtotal} more.`, details: { minOrderAmount: s.minOrderAmount, shortBy: s.minOrderAmount - cart.subtotal } });
  }
  if (method === 'delivery' && !address) blockers.push({ code: 'ADDRESS_REQUIRED', message: 'Choose a delivery address.' });
  if (address && !address.eligible) {
    blockers.push({ code: 'ADDRESS_OUT_OF_RANGE', message: "This address is outside the store's service area.", details: { distanceMetres: address.distanceMetres, serviceRadiusMetres: s.radiusMetres } });
  }

  const deliveryFee = method === 'delivery' ? s.delivery.fee || 0 : 0;
  const priceLines = [{ key: 'subtotal', amount: cart.subtotal }];
  if (method === 'delivery') priceLines.push({ key: 'deliveryFee', amount: deliveryFee, label: deliveryFee ? null : 'Delivery fee (free)' });
  const total = cart.subtotal + deliveryFee;

  return {
    empty: false,
    cartId: cart.id,
    store: { id: s.id, name: s.name, isOpen: s.isOpen, availability: s.availability, address: s.address, minOrderAmount: s.minOrderAmount, serviceRadiusMetres: s.radiusMetres },
    fulfilment: method,
    fulfilmentOptions: {
      delivery: { available: s.delivery.available, feeLabel: s.delivery.feeLabel, description: s.delivery.description },
      pickup: { available: s.pickup.available, instructions: s.pickup.instructions },
    },
    items,
    itemCount: cart.itemCount,
    addresses,
    address,
    pickup: method === 'pickup' ? { storeAddress: s.address, instructions: s.pickup.instructions } : null,
    paymentMethods: PAYMENT_METHODS.map((m) => ({ ...m, available: m.id === 'cod' ? platformSettings(db).codEnabled : m.available, label: codLabel(method), description: method === 'pickup' ? 'Pay in cash when you collect your order.' : m.description })),
    priceLines,
    total,
    couponsSupported: false,
    canPlace: blockers.length === 0,
    blockers,
  };
}

function summary(o) {
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    storeName: o.store.name,
    placedAt: o.placedAt,
    itemCount: o.itemCount,
    total: o.total,
    status: o.status,
    fulfilment: o.fulfilment,
    paymentStatusLabel: o.payment.label,
    pickupVerified: Boolean(o.pickupVerifiedAt),
  };
}

const sameRequest = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Partner details others may see (no ids, no live location – tracking comes with F9). */
export const deliveryView = (d) => (d ? { partnerName: d.partnerName, assignedAt: d.assignedAt, pickedUpAt: d.pickedUpAt ?? null, deliveredAt: d.deliveredAt ?? null } : null);
const publicOrder = ({ userId: _u, delivery, pickupVerifiedBy: _v, ...o }) => ({ ...o, delivery: deliveryView(delivery) });

export async function handleOrders(method, path, { body = {}, query = {}, headers = {} }) {
  if (!path.startsWith('/checkout') && !path.startsWith('/orders')) return null;
  const db = await load();
  db.carts = db.carts || {};
  db.orders = db.orders || [];
  db.idempotency = db.idempotency || {};
  syncCatalog(db);
  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');

  if (method === 'POST' && path === '/checkout/preview') {
    const preview = buildPreview(db, user, body);
    if (preview.empty) return fail(409, 'CART_EMPTY', 'Your cart is empty.');
    return ok(preview);
  }

  if (method === 'GET' && path === '/checkout/payment-methods') return ok(PAYMENT_METHODS);

  if (method === 'POST' && path === '/orders') {
    const key = headers['Idempotency-Key'];
    if (!key) return fail(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required.');
    const request = { fulfilment: body.fulfilment, addressId: body.addressId || null, paymentMethod: body.paymentMethod, instructions: (body.instructions || '').trim(), expectedTotal: body.expectedTotal };
    const seen = db.idempotency[`${user.id}:${key}`];
    if (seen) {
      if (!sameRequest(seen.request, request)) return fail(422, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different order.');
      const existing = db.orders.find((o) => o.id === seen.orderId);
      return { status: 200, body: { data: publicOrder(existing), meta: { replayed: true } } };
    }

    const fieldErrors = {};
    if (!['delivery', 'pickup'].includes(request.fulfilment)) fieldErrors.fulfilment = 'Choose delivery or pickup.';
    if (!PAYMENT_METHODS.some((m) => m.id === request.paymentMethod)) fieldErrors.paymentMethod = 'Choose a payment method.';
    else if (request.paymentMethod === 'cod' && !platformSettings(db).codEnabled) fieldErrors.paymentMethod = 'Cash on Delivery is turned off right now.';
    if (request.instructions.length > MAX_INSTRUCTIONS) fieldErrors.instructions = `Keep instructions under ${MAX_INSTRUCTIONS} characters.`;
    if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });

    const preview = buildPreview(db, user, { ...request, latitude: body.latitude, longitude: body.longitude });
    if (preview.empty) return fail(409, 'CART_EMPTY', 'Your cart is empty.');
    if (preview.fulfilment !== request.fulfilment) return fail(400, 'VALIDATION_ERROR', 'This store does not offer that option.');
    if (!preview.canPlace) {
      const b = preview.blockers[0];
      return fail(409, b.code, b.message, { details: { blockers: preview.blockers } });
    }
    if (Number(request.expectedTotal) !== preview.total) {
      return fail(409, 'PRICE_CHANGED', 'Prices in your cart have changed. Please review the new total.', { details: { total: preview.total } });
    }

    db.orderSeq = (db.orderSeq || 1000) + 1;
    const now = new Date().toISOString();
    const order = {
      id: randomIdFor('ord'),
      orderNumber: `AM${db.orderSeq}`,
      userId: user.id,
      status: 'placed',
      statusHistory: [{ status: 'placed', at: now }],
      fulfilment: preview.fulfilment,
      store: { id: preview.store.id, name: preview.store.name, address: preview.store.address },
      items: preview.items.map(({ issue: _i, availableQuantity: _a, stockStatus: _s, ...it }) => it),
      itemCount: preview.itemCount,
      priceLines: preview.priceLines,
      total: preview.total,
      payment: { method: 'cod', status: 'pending', label: codLabel(preview.fulfilment), amountDue: preview.total },
      address: preview.address ? addressSnapshot(preview.address) : null,
      pickup: preview.pickup,
      instructions: request.instructions || null,
      placedAt: now,
      canCancel: true,
    };
    order.items.forEach((it) => {
      db.sold[it.storeProductId] = (db.sold[it.storeProductId] || 0) + it.quantity;
      const inv = INVENTORY.find((i) => i.id === it.storeProductId);
      recordStock(db, it.storeProductId, -it.quantity, 'order', { orderNumber: order.orderNumber, balance: Math.max(0, (inv?.availableQuantity ?? 0) - it.quantity) });
    });
    db.orders.unshift(order);
    // Delivery orders get their OTP now, so the customer can see it from the start (F9 fix).
    if (order.fulfilment === 'delivery') await issueOtp(db, order);
    // Store-pickup orders get their own, separate pickup OTP (customer → shopkeeper at the counter).
    if (order.fulfilment === 'pickup') await issueOtp(db, order, { kind: 'pickup' });
    const owner = db.users.find((u) => u.storeId === order.store.id);
    notify(db, user.id, 'order_placed', { title: 'Order placed', body: `${order.store.name} has your order ${order.orderNumber}.`, params: { number: order.orderNumber, store: order.store.name }, data: { orderId: order.id } });
    notify(db, owner?.id, 'new_order', { title: 'New order', body: `Order ${order.orderNumber}: ${order.itemCount} items, ₹${order.total}.`, params: { number: order.orderNumber, count: order.itemCount, total: order.total }, data: { orderId: order.id } });
    db.idempotency[`${user.id}:${key}`] = { request, orderId: order.id };
    delete db.carts[user.id];
    syncCatalog(db);
    await save();
    return ok(publicOrder(order), 201);
  }

  const mine = () => db.orders.filter((o) => o.userId === user.id);

  if (method === 'GET' && path === '/orders') {
    const groups = { active: ACTIVE, completed: COMPLETED, cancelled: CANCELLED };
    const list = query.status && groups[query.status] ? mine().filter((o) => groups[query.status].includes(o.status)) : mine();
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
    const items = list.slice((page - 1) * pageSize, page * pageSize).map(summary);
    return ok({ items, page, pageSize, total: list.length, hasMore: page * pageSize < list.length });
  }

  const m = /^\/orders\/([^/]+)(\/tracking|\/delivery-otp|\/delivery-otp\/regenerate|\/pickup-otp|\/pickup-otp\/regenerate|\/cancel)?$/.exec(path);
  if (!m) return null;
  const order = mine().find((o) => o.id === decodeURIComponent(m[1]));
  if (!order) return fail(404, 'NOT_FOUND', 'Order not found.');

  if (method === 'GET' && !m[2]) return ok(publicOrder(order));

  // ---- F9: live tracking (polled every ~10 s; a socket pushes the same shape later) ----
  if (method === 'GET' && m[2] === '/tracking') return ok(tracking(db, order));

  // The customer reads this code to the delivery partner; never exposed on partner/shop endpoints.
  if (method === 'GET' && m[2] === '/delivery-otp') {
    const rec = otpRecord(db, order.id);
    if (order.fulfilment !== 'delivery' || !rec || !OTP_VISIBLE.includes(order.status)) return fail(409, 'OTP_NOT_AVAILABLE', 'There is no delivery OTP for this order.');
    return ok(customerView(rec));
  }

  // Customer-only: replaces an expired (or unwanted) OTP. Rate-limited; resets wrong attempts.
  if (method === 'POST' && m[2] === '/delivery-otp/regenerate') {
    const rec = otpRecord(db, order.id);
    if (order.fulfilment !== 'delivery' || !rec || !OTP_VISIBLE.includes(order.status)) return fail(409, 'OTP_NOT_AVAILABLE', 'There is no delivery OTP for this order.');
    const can = canRegenerate(rec);
    if (!can.ok) {
      const msg = can.code === 'OTP_REGEN_TOO_SOON' ? `Please wait ${can.retryAfterSeconds} s before asking for a new OTP.` : 'You can’t get another OTP for this order. Please contact support.';
      return fail(429, can.code, msg, { details: { retryAfterSeconds: can.retryAfterSeconds ?? null } });
    }
    await issueOtp(db, order, { regenerations: rec.regenerations + 1 });
    await save();
    return ok(customerView(otpRecord(db, order.id)));
  }

  // ---- Store pickup OTP: customer-only; the shopkeeper verifies it but can never read it ----
  if (m[2] === '/pickup-otp' || m[2] === '/pickup-otp/regenerate') {
    if (order.fulfilment !== 'pickup') return fail(409, 'NOT_PICKUP_ORDER', 'This is a delivery order. Use the delivery OTP instead.');
    let rec = otpRecord(db, order.id, 'pickup');
    // Pickup orders placed before pickup OTPs existed get one the first time the customer looks.
    if (!rec && PICKUP_OTP_VISIBLE.includes(order.status)) {
      await issueOtp(db, order, { kind: 'pickup' });
      await save();
      rec = otpRecord(db, order.id, 'pickup');
    }
    if (!rec) return fail(409, 'OTP_NOT_AVAILABLE', 'There is no pickup OTP for this order.');
    if (method === 'GET' && m[2] === '/pickup-otp') return ok(customerView(rec)); // also after use: { verified: true, code: null }
    if (method === 'POST' && m[2] === '/pickup-otp/regenerate') {
      if (!PICKUP_OTP_VISIBLE.includes(order.status)) return fail(409, 'OTP_NOT_AVAILABLE', 'There is no pickup OTP for this order.');
      const can = canRegenerate(rec);
      if (!can.ok) {
        const msg = can.code === 'OTP_REGEN_TOO_SOON' ? `Please wait ${can.retryAfterSeconds} s before asking for a new OTP.` : 'You can’t get another OTP for this order. Please contact support.';
        return fail(can.code === 'OTP_NOT_AVAILABLE' ? 409 : 429, can.code, msg, { details: { retryAfterSeconds: can.retryAfterSeconds ?? null } });
      }
      await issueOtp(db, order, { kind: 'pickup', regenerations: rec.regenerations + 1 });
      await save();
      return ok(customerView(otpRecord(db, order.id, 'pickup')));
    }
    return null;
  }

  if (method === 'POST' && m[2] === '/cancel') {
    if (order.status !== 'placed') return fail(409, 'CANNOT_CANCEL', 'The store has already started on this order, so it can’t be cancelled in the app. Please contact support.');
    const reason = String(body.reason || '').trim();
    if (reason.length < 3 || reason.length > 200) return fail(400, 'VALIDATION_ERROR', 'Tell us why (3–200 characters).', { fieldErrors: { reason: 'Tell us why (3–200 characters).' } });
    order.status = 'cancelled';
    order.statusHistory.push({ status: 'cancelled', at: new Date().toISOString() });
    order.cancelReason = reason;
    notify(db, db.users.find((u) => u.storeId === order.store.id)?.id, 'order_cancelled_by_customer', { title: 'Order cancelled', body: `The customer cancelled order ${order.orderNumber}.`, params: { number: order.orderNumber }, data: { orderId: order.id } });
    order.canCancel = false;
    order.items.forEach((it) => {
      db.sold[it.storeProductId] = Math.max(0, (db.sold[it.storeProductId] || 0) - it.quantity);
      syncCatalog(db);
      const inv = INVENTORY.find((i) => i.id === it.storeProductId);
      recordStock(db, it.storeProductId, it.quantity, 'order_cancelled', { orderNumber: order.orderNumber, balance: inv?.availableQuantity });
    });
    await save();
    return ok(publicOrder(order));
  }

  return null;
}

// The customer sees the OTP for the whole life of an active delivery order.
const OTP_VISIBLE = ['placed', 'confirmed', 'preparing', 'ready', 'assigned', 'picked_up', 'out_for_delivery'];
const LIVE = ['assigned', 'picked_up', 'out_for_delivery'];
// The pickup OTP is shown until the shopkeeper verifies it (then the order is collected).
export const PICKUP_OTP_VISIBLE = ['placed', 'confirmed', 'preparing', 'ready_for_pickup'];
const LOCATION_STALE_MS = 2 * 60 * 1000;

/** Live view of one order: map points, partner (name, vehicle, last fix) and status. */
function tracking(db, o) {
  const s = STORE[o.store.id];
  const d = o.delivery;
  const partnerState = d ? (db.partners || {})[d.partnerId] : null;
  const last = d?.lastLocation || null;
  const live = LIVE.includes(o.status);
  return {
    orderId: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    fulfilment: o.fulfilment,
    pickupVerified: Boolean(o.pickupVerifiedAt),
    statusHistory: o.statusHistory,
    store: { name: s.name, address: s.address, latitude: s.latitude, longitude: s.longitude },
    destination: o.fulfilment === 'delivery' && o.address ? { latitude: o.address.latitude, longitude: o.address.longitude, label: [o.address.house, o.address.area].filter(Boolean).join(', ') } : null,
    partner: d
      ? {
          name: d.partnerName,
          vehicleType: partnerState?.vehicle?.type ?? null,
          online: Boolean(partnerState?.online),
          location: live && last ? { latitude: last.latitude, longitude: last.longitude, at: last.at } : null,
          locationStale: live && last ? Date.now() - new Date(last.at).getTime() > LOCATION_STALE_MS : null,
        }
      : null,
    etaMinutes: null, // no routing provider yet – never invented
    pollAfterSeconds: live ? 10 : 30,
    updatedAt: new Date().toISOString(),
  };
}


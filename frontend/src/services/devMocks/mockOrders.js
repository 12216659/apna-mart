// DEV-ONLY fake /checkout and /orders endpoints (docs/API_CONTRACT_DRAFT.md, F6).
// Applies the rules the real backend must apply: totals computed server-side, delivery address
// inside the store's own service radius, store open, stock re-checked at placement, minimum order, and
// Idempotency-Key on POST /orders so a retried request never creates a second order.
import { fail, load, ok, randomIdFor, save, userFromAuth } from './mockAuth';
import { notify } from './mockNotify';
import { distanceMetres, serves } from './mockGeo';
import { INVENTORY, OUT_OF_RANGE_MESSAGE, STORE, checkQuantity, closedMessage, liveInventory, platformSettings, presentCart, presentCarts, syncCatalog } from './mockCatalog';
import { cartsOf } from './mockCarts';
import { recordStock } from './mockShop';
import { canRegenerate, customerView, issueOtp, otpRecord } from './mockDeliveryOtp';
import { handlePayment, isPrepaid, newPayment, paymentMethodsFor, refundIfPaid, releaseStock, releaseToShop } from './mockPayments';
import { checkArrival, estimateTravel, pickupSlots, rideMinutes } from './mockPickup';

const MAX_INSTRUCTIONS = 200;
const ACTIVE = ['pending_payment', 'placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery'];
const COMPLETED = ['delivered', 'collected'];
const CANCELLED = ['cancelled', 'rejected'];

function addressSnapshot(a) {
  const { userId: _u, serviceability: _s, isDefault: _d, ...rest } = a;
  return rest;
}

/** Everything the checkout screen needs, computed from the server cart of ONE shop. */
function buildPreview(db, user, { storeId, fulfilment, addressId, latitude, longitude }) {
  const raw = cartsOf(db, user.id)[storeId];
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
    pickup:
      method === 'pickup'
        ? { storeAddress: s.address, instructions: s.pickup.instructions, latitude: s.latitude, longitude: s.longitude, slots: pickupSlots(s), travel: here ? estimateTravel(here, s) : null }
        : null,
    paymentMethods: paymentMethodsFor(method, platformSettings(db)),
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
    storeId: o.store.id,
    pickupSlot: o.pickupSlot || null,
    pickupVerified: Boolean(o.pickupVerifiedAt),
  };
}

const sameRequest = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Partner details others may see (no ids, no live location – tracking comes with F9). */
export const deliveryView = (d) => (d ? { partnerName: d.partnerName, assignedAt: d.assignedAt, pickedUpAt: d.pickedUpAt ?? null, deliveredAt: d.deliveredAt ?? null } : null);
const publicOrder = ({ userId: _u, unpaid: _n, delivery, pickupVerifiedBy: _v, ...o }) => ({
  ...o,
  store: { ...o.store, latitude: STORE[o.store.id]?.latitude ?? null, longitude: STORE[o.store.id]?.longitude ?? null },
  delivery: deliveryView(delivery),
  rating: o.rating ?? null,
  canReview: COMPLETED.includes(o.status),
});

export async function handleOrders(method, path, { body = {}, query = {}, headers = {} }) {
  if (!path.startsWith('/checkout') && !path.startsWith('/orders')) return null;
  const db = await load();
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

  if (method === 'GET' && path === '/checkout/payment-methods') return ok(paymentMethodsFor(query.fulfilment, platformSettings(db)));

  if (method === 'POST' && path === '/orders') {
    const key = headers['Idempotency-Key'];
    if (!key) return fail(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required.');
    const request = { storeId: body.storeId, pickupSlot: body.pickupSlot || null, fulfilment: body.fulfilment, addressId: body.addressId || null, paymentMethod: body.paymentMethod, instructions: (body.instructions || '').trim(), expectedTotal: body.expectedTotal };
    const seen = db.idempotency[`${user.id}:${key}`];
    if (seen) {
      if (!sameRequest(seen.request, request)) return fail(422, 'IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different order.');
      const existing = db.orders.find((o) => o.id === seen.orderId);
      return { status: 200, body: { data: publicOrder(existing), meta: { replayed: true } } };
    }

    const fieldErrors = {};
    if (!['delivery', 'pickup'].includes(request.fulfilment)) fieldErrors.fulfilment = 'Choose delivery or pickup.';
    if (!STORE[request.storeId]) fieldErrors.storeId = 'Choose which store to check out.';
    const payWith = paymentMethodsFor(request.fulfilment, platformSettings(db)).find((m) => m.id === request.paymentMethod);
    if (!payWith) fieldErrors.paymentMethod = request.fulfilment === 'pickup' ? 'Pickup orders are paid by UPI only.' : 'Choose a payment method.';
    else if (!payWith.available) fieldErrors.paymentMethod = 'Cash on Delivery is turned off right now.';
    if (request.instructions.length > MAX_INSTRUCTIONS) fieldErrors.instructions = `Keep instructions under ${MAX_INSTRUCTIONS} characters.`;
    if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });

    const preview = buildPreview(db, user, { ...request, latitude: body.latitude, longitude: body.longitude });
    if (preview.empty) return fail(409, 'CART_EMPTY', 'Your cart is empty.');
    if (preview.fulfilment !== request.fulfilment) return fail(400, 'VALIDATION_ERROR', 'This store does not offer that option.');
    if (!preview.canPlace) {
      const b = preview.blockers[0];
      return fail(409, b.code, b.message, { details: { blockers: preview.blockers } });
    }
    if (preview.fulfilment === 'pickup') {
      if (!request.pickupSlot) return fail(400, 'PICKUP_SLOT_REQUIRED', 'Choose a pickup time.', { fieldErrors: { pickupSlot: 'Choose a pickup time.' } });
      if (!preview.pickup.slots.some((x) => x.startsAt === request.pickupSlot)) return fail(409, 'PICKUP_SLOT_UNAVAILABLE', 'That pickup time is no longer available. Choose another one.');
    }
    if (Number(request.expectedTotal) !== preview.total) {
      return fail(409, 'PRICE_CHANGED', 'Prices in your cart have changed. Please review the new total.', { details: { total: preview.total } });
    }

    db.orderSeq = (db.orderSeq || 1000) + 1;
    const now = new Date().toISOString();
    const prepaid = isPrepaid(request.paymentMethod);
    const status = prepaid ? 'pending_payment' : 'placed';
    const order = {
      id: randomIdFor('ord'),
      orderNumber: `AM${db.orderSeq}`,
      userId: user.id,
      status,
      statusHistory: [{ status, at: now }],
      fulfilment: preview.fulfilment,
      store: { id: preview.store.id, name: preview.store.name, address: preview.store.address },
      items: preview.items.map(({ issue: _i, availableQuantity: _a, stockStatus: _s, ...it }) => it),
      itemCount: preview.itemCount,
      priceLines: preview.priceLines,
      total: preview.total,
      payment: newPayment(request.paymentMethod, preview.total),
      address: preview.address ? addressSnapshot(preview.address) : null,
      pickup: preview.pickup ? { storeAddress: preview.pickup.storeAddress, instructions: preview.pickup.instructions } : null,
      pickupSlot: preview.pickup?.slots.find((x) => x.startsAt === request.pickupSlot) ?? null,
      instructions: request.instructions || null,
      placedAt: now,
      canCancel: !prepaid,
    };
    if (prepaid) order.unpaid = true; // removed only when the payment is verified (mockPayments.js)
    order.items.forEach((it) => {
      db.sold[it.storeProductId] = (db.sold[it.storeProductId] || 0) + it.quantity;
      const inv = INVENTORY.find((i) => i.id === it.storeProductId);
      recordStock(db, it.storeProductId, -it.quantity, 'order', { orderNumber: order.orderNumber, balance: Math.max(0, (inv?.availableQuantity ?? 0) - it.quantity) });
    });
    db.orders.unshift(order);
    // Cash orders go straight to the shop (OTP + notifications); prepaid ones wait for the payment.
    if (!prepaid) await releaseToShop(db, order);
    db.idempotency[`${user.id}:${key}`] = { request, orderId: order.id };
    delete cartsOf(db, user.id)[order.store.id]; // other shops' carts stay as they are
    syncCatalog(db);
    await save();
    return ok(publicOrder(order), 201);
  }

  const mine = () => db.orders.filter((o) => o.userId === user.id);

  if (method === 'GET' && path === '/orders') {
    const groups = { active: ACTIVE, completed: COMPLETED, cancelled: CANCELLED, previous: [...COMPLETED, ...CANCELLED] };
    const list = query.status && groups[query.status] ? mine().filter((o) => groups[query.status].includes(o.status)) : mine();
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
    const items = list.slice((page - 1) * pageSize, page * pageSize).map(summary);
    return ok({ items, page, pageSize, total: list.length, hasMore: page * pageSize < list.length });
  }

  const m = /^\/orders\/([^/]+)(\/tracking|\/delivery-otp|\/delivery-otp\/regenerate|\/pickup-otp|\/pickup-otp\/regenerate|\/cancel|\/arrival|\/reorder|\/review|\/payment(?:\/(?:cancel|retry|test-result))?)?$/.exec(path);
  if (!m) return null;
  const order = mine().find((o) => o.id === decodeURIComponent(m[1]));
  if (!order) return fail(404, 'NOT_FOUND', 'Order not found.');

  if (method === 'GET' && !m[2]) return ok(publicOrder(order));

  if (m[2]?.startsWith('/payment')) return handlePayment(db, order, method, m[2].split('/')[2], body);
  if (method === 'POST' && m[2] === '/reorder') return reorder(db, user, order);

  // Stars for the store. The mock keeps them on the order; store averages need the real backend.
  if (method === 'POST' && m[2] === '/review') {
    if (!COMPLETED.includes(order.status)) return fail(409, 'ORDER_NOT_COMPLETED', 'You can rate the store once you have your order.');
    if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) return fail(400, 'VALIDATION_ERROR', 'Choose 1 to 5 stars.', { fieldErrors: { rating: 'Choose 1 to 5 stars.' } });
    order.rating = body.rating;
    await save();
    return ok(publicOrder(order));
  }

  // Pickup: the app reports where the customer is while the tracking screen is open. Only the
  // arrival time is kept, never the position.
  if (method === 'POST' && m[2] === '/arrival') {
    if (!PICKUP_OTP_VISIBLE.includes(order.status) || order.fulfilment !== 'pickup') return fail(409, 'NOT_TRACKABLE', 'This order is not waiting for pickup.');
    if (!Number.isFinite(body.latitude) || !Number.isFinite(body.longitude)) return fail(400, 'VALIDATION_ERROR', 'latitude and longitude are required.');
    const at = { latitude: body.latitude, longitude: body.longitude };
    const store = STORE[order.store.id];
    const arrived = checkArrival(db, order, store, at);
    await save();
    return ok({ travel: estimateTravel(at, store), arrived, shopNotifiedAt: order.arrivedAt || null });
  }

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
    refundIfPaid(order);
    releaseStock(db, order);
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

/**
 * Puts a past order's items into that shop's cart at today's prices. Anything gone or short is
 * reported, never silently dropped. Tapping twice doesn't double the quantities.
 */
async function reorder(db, user, order) {
  const s = STORE[order.store.id];
  if (!s || s.isActive === false) return fail(409, 'STORE_UNAVAILABLE', 'This store is not taking orders on Apna Mart right now.');
  if (!s.isOpen) return fail(409, 'STORE_CLOSED', closedMessage(s), { details: { availability: s.availability } });
  const carts = cartsOf(db, user.id);
  const cart = carts[s.id] || { id: `cart_${user.id}_${s.id}`, storeId: s.id, fulfilment: s[order.fulfilment].available ? order.fulfilment : s.delivery.available ? 'delivery' : 'pickup', items: [] };
  const added = [];
  const unavailable = [];
  order.items.forEach((it) => {
    const inv = liveInventory().find((i) => i.storeId === s.id && i.productId === it.productId);
    const line = cart.items.find((i) => i.productId === it.productId);
    const wanted = Math.max(line?.quantity || 0, it.quantity);
    const quantity = inv ? Math.min(wanted, inv.availableQuantity, 10) : 0;
    if (!inv || checkQuantity(inv, quantity)) return unavailable.push({ productId: it.productId, name: it.name });
    if (line) line.quantity = quantity;
    else cart.items.push({ productId: it.productId, quantity });
    return added.push({ productId: it.productId, name: it.name, quantity, reduced: quantity < it.quantity });
  });
  if (!added.length) return fail(409, 'NOTHING_AVAILABLE', 'None of these items are available at this store right now.', { details: { unavailable } });
  carts[s.id] = cart;
  await save();
  return ok({ storeId: s.id, added, unavailable, cart: presentCarts(carts) });
}

/** Minutes until the order reaches the customer; null until a partner's live position is known. */
function deliveryEta(o, s, at) {
  if (!at || !o.address) return null;
  if (o.status === 'assigned') return rideMinutes([at, s, o.address]);
  return ['picked_up', 'out_for_delivery'].includes(o.status) ? rideMinutes([at, o.address]) : null;
}

/** Live view of one order: map points, partner (name, vehicle, last fix) and status. */
function tracking(db, o) {
  const s = STORE[o.store.id];
  const d = o.delivery;
  const partnerState = d ? (db.partners || {})[d.partnerId] : null;
  const last = d?.lastLocation || null;
  const live = LIVE.includes(o.status);
  const stale = live && last ? Date.now() - new Date(last.at).getTime() > LOCATION_STALE_MS : null;
  const phoneOf = (id) => db.users.find((u) => u.id === id)?.phone ?? null;
  return {
    orderId: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    fulfilment: o.fulfilment,
    pickupVerified: Boolean(o.pickupVerifiedAt),
    statusHistory: o.statusHistory,
    store: { name: s.name, address: s.address, latitude: s.latitude, longitude: s.longitude, phone: ACTIVE.includes(o.status) ? s.phone || db.users.find((u) => u.storeId === s.id)?.phone || null : null },
    destination: o.fulfilment === 'delivery' && o.address ? { latitude: o.address.latitude, longitude: o.address.longitude, label: [o.address.house, o.address.area].filter(Boolean).join(', ') } : null,
    partner: d
      ? {
          name: d.partnerName,
          vehicleType: partnerState?.vehicle?.type ?? null,
          online: Boolean(partnerState?.online),
          location: live && last ? { latitude: last.latitude, longitude: last.longitude, at: last.at } : null,
          locationStale: stale,
          phone: live ? phoneOf(d.partnerId) : null, // a real backend returns a masked (proxy) number
        }
      : null,
    etaMinutes: stale ? null : deliveryEta(o, s, live ? last : null), // estimate from distance; no routing provider yet
    pickupSlot: o.pickupSlot || null,
    arrivedAt: o.arrivedAt || null,
    pollAfterSeconds: live ? 10 : 30,
    updatedAt: new Date().toISOString(),
  };
}


// DEV-ONLY fake /delivery endpoints (docs/API_CONTRACT_DRAFT.md, F8).
// Applies the rules the real backend must apply: only APPROVED delivery partners; offers only
// while online with a recent location and only for ready delivery orders within reach; one active
// delivery at a time; first to accept wins; pickup before delivery; the customer's delivery code
// is never sent to the partner (5 attempts); cash collected and earnings recorded on delivery.
import { fail, hash, load, maskPhone, ok, PHONE_RE, randomIdFor, save, startVerification, USERNAME_RE, userFromAuth } from './mockAuth';
import { notify } from './mockNotify';
import { distanceMetres } from './mockGeo';
import { STORE, platformSettings, syncCatalog } from './mockCatalog';
import { attemptsLeft, issueOtp, otpRecord, verifyOtp } from './mockDeliveryOtp';

const OFFER_RADIUS_M = 3000;
const LOCATION_MAX_AGE_MS = 10 * 60 * 1000;
const VEHICLES = ['bicycle', 'ebike', 'scooter', 'motorcycle'];
const NEEDS_NUMBER = ['scooter', 'motorcycle'];
const VEHICLE_NO_RE = /^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{4}$/;

const now = () => Date.now();
const sameDay = (iso, d) => new Date(iso).toDateString() === d.toDateString();
const areaOf = (a) => [a?.area, a?.city].filter(Boolean).join(', ');

function partnerState(db, userId) {
  db.partners = db.partners || {};
  return (db.partners[userId] = db.partners[userId] || { online: false, location: null, vehicle: null });
}

const activeFor = (db, userId) => db.orders.find((o) => o.delivery?.partnerId === userId && ['assigned', 'picked_up', 'out_for_delivery'].includes(o.status));
const freshLocation = (p) => (p.location && now() - new Date(p.location.at).getTime() <= LOCATION_MAX_AGE_MS ? p.location : null);

function offerFor(o, from, pay) {
  const s = STORE[o.store.id];
  return {
    orderId: o.id,
    orderNumber: o.orderNumber,
    store: { name: s.name, address: s.address, distanceFromYouMetres: from ? Math.round(distanceMetres(from, s)) : null },
    dropArea: areaOf(o.address),
    tripDistanceMetres: o.address ? Math.round(distanceMetres(s, o.address)) : null,
    itemCount: o.itemCount,
    cashToCollect: o.payment.status === 'paid' ? 0 : o.payment.amountDue ?? o.total,
    earning: pay,
    readyAt: [...o.statusHistory].reverse().find((h) => h.status === 'ready')?.at ?? null,
  };
}

function assignment(db, o) {
  const s = STORE[o.store.id];
  const customer = db.users.find((u) => u.id === o.userId);
  const step = o.status === 'assigned' ? 'to_store' : ['picked_up', 'out_for_delivery'].includes(o.status) ? 'to_customer' : o.status === 'delivered' ? 'delivered' : 'closed';
  return {
    orderId: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    step,
    store: { name: s.name, address: s.address, latitude: s.latitude, longitude: s.longitude },
    customer: {
      name: customer?.fullName || 'Customer',
      phoneMasked: maskPhone(customer?.phone || ''),
      address: o.address,
      latitude: o.address?.latitude,
      longitude: o.address?.longitude,
      instructions: o.instructions,
    },
    items: o.items.map((i) => ({ name: i.name, unitLabel: i.unitLabel, quantity: i.quantity })),
    itemCount: o.itemCount,
    cashToCollect: o.payment.status === 'paid' ? 0 : o.payment.amountDue ?? o.total,
    paymentLabel: o.payment.label,
    earning: o.delivery.earning ?? 0,
    assignedAt: o.delivery.assignedAt,
    pickedUpAt: o.delivery.pickedUpAt ?? null,
    deliveredAt: o.delivery.deliveredAt ?? null,
    otpAttemptsLeft: attemptsLeft(otpRecord(db, o.id)), // never the code itself
    collectedAt: o.delivery.pickedUpAt ?? null,
    allowedActions: step === 'to_store' ? ['pickup', 'release'] : step === 'to_customer' ? ['deliver'] : [],
  };
}

const push = (o, status) => {
  o.status = status;
  o.statusHistory.push({ status, at: new Date().toISOString() });
};

async function register(db, body) {
  const username = String(body.username || '').toLowerCase();
  const v = body.vehicle || {};
  const number = String(v.number || '').toUpperCase().trim();
  const fieldErrors = {};
  if (!body.fullName || String(body.fullName).trim().length < 2) fieldErrors.fullName = 'Enter your full name.';
  if (!USERNAME_RE.test(username)) fieldErrors.username = 'Invalid username.';
  if (!PHONE_RE.test(body.phone || '')) fieldErrors.phone = 'Enter a valid mobile number.';
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,64}$/.test(body.password || '')) fieldErrors.password = 'Password too weak.';
  if (!VEHICLES.includes(v.type)) fieldErrors.vehicleType = 'Choose your vehicle.';
  if (NEEDS_NUMBER.includes(v.type) && !VEHICLE_NO_RE.test(number)) fieldErrors.vehicleNumber = 'Enter the registration number, e.g. TS09AB1234.';
  if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
  if (db.users.some((u) => u.username === username)) {
    return fail(409, 'USERNAME_TAKEN', 'Username already taken. Please choose another username.', { fieldErrors: { username: 'Username already taken. Please choose another username.' } });
  }
  if (db.users.some((u) => u.phone === body.phone)) {
    return fail(409, 'PHONE_EXISTS', 'You already have an account with this mobile number. Please login instead.', { fieldErrors: { phone: 'You already have an account with this mobile number. Please login instead.' } });
  }
  const user = {
    id: randomIdFor('usr'),
    fullName: String(body.fullName).trim(),
    username,
    phone: body.phone,
    phoneVerified: false,
    email: null,
    avatarUrl: null,
    role: 'delivery',
    approvalStatus: 'pending',
    passwordHash: await hash(body.password),
  };
  db.users.push(user);
  partnerState(db, user.id).vehicle = { type: v.type, number: number || null };
  db.partnerApplications = db.partnerApplications || [];
  db.partnerApplications.push({ id: randomIdFor('app'), userId: user.id, status: 'pending', submittedAt: new Date().toISOString(), vehicle: { type: v.type, number: number || null } });
  const otp = startVerification({ userId: user.id, phone: user.phone, purpose: 'signup' });
  await save();
  return ok(otp, 201);
}

export async function handleDelivery(method, path, { body = {}, query = {}, headers = {} }) {
  if (!path.startsWith('/delivery')) return null;
  const db = await load();
  db.orders = db.orders || [];
  db.deliveryOtps = db.deliveryOtps || {};
  syncCatalog(db);

  if (method === 'POST' && path === '/delivery/register') return register(db, body);

  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  if (user.role !== 'delivery') return fail(403, 'FORBIDDEN', 'Only delivery partners can do this.');
  if (user.approvalStatus !== 'approved') return fail(403, 'NOT_APPROVED', 'Your account is waiting for approval.');
  const me = partnerState(db, user.id);
  me.vehicle = me.vehicle || { type: 'scooter', number: 'TS09AB1234' }; // seeded rider has no application
  const mine = () => db.orders.filter((o) => o.delivery?.partnerId === user.id);
  const deliveredToday = () => mine().filter((o) => o.status === 'delivered' && sameDay(o.delivery.deliveredAt, new Date()));

  if (method === 'GET' && path === '/delivery/me') {
    return ok({ online: me.online, vehicle: me.vehicle, lastLocationAt: me.location?.at ?? null, payPerDelivery: platformSettings(db).partnerPay });
  }

  if (method === 'PATCH' && path === '/delivery/status') {
    const online = Boolean(body.online);
    if (!online && activeFor(db, user.id)) return fail(409, 'HAS_ACTIVE_DELIVERY', 'Finish your current delivery before going offline.');
    me.online = online;
    if (!online) me.location = null; // stop sharing: forget the last position
    await save();
    return ok({ online: me.online });
  }

  if (method === 'POST' && path === '/delivery/location') {
    if (!me.online) return fail(409, 'OFFLINE', 'Go online to share your location.');
    if (!Number.isFinite(body.latitude) || !Number.isFinite(body.longitude)) return fail(400, 'VALIDATION_ERROR', 'latitude and longitude are required.');
    me.location = { latitude: body.latitude, longitude: body.longitude, accuracy: body.accuracy ?? null, at: new Date().toISOString() };
    const active = activeFor(db, user.id);
    if (active) active.delivery.lastLocation = me.location; // for customer tracking (F9)
    await save();
    return ok({ received: true });
  }

  if (method === 'GET' && path === '/delivery/dashboard') {
    const today = deliveredToday();
    const active = activeFor(db, user.id);
    return ok({
      online: me.online,
      hasLocation: Boolean(freshLocation(me)),
      today: { deliveries: today.length, earnings: today.reduce((n, o) => n + (o.delivery.earning || 0), 0), cashCollected: today.reduce((n, o) => n + (o.delivery.cashCollected || 0), 0) },
      active: active ? assignment(db, active) : null,
    });
  }

  if (method === 'GET' && path === '/delivery/offers') {
    const at = freshLocation(me);
    if (!me.online || !at) return ok({ items: [], reason: !me.online ? 'OFFLINE' : 'NO_LOCATION' });
    const declined = new Set((db.declinedOffers || {})[user.id] || []);
    const items = db.orders
      .filter((o) => o.status === 'ready' && o.fulfilment === 'delivery' && !o.delivery && !declined.has(o.id))
      .filter((o) => distanceMetres(at, STORE[o.store.id]) <= OFFER_RADIUS_M)
      .map((o) => offerFor(o, at, platformSettings(db).partnerPay))
      .sort((a, b) => a.store.distanceFromYouMetres - b.store.distanceFromYouMetres);
    return ok({ items, reason: null });
  }

  let m = /^\/delivery\/offers\/([^/]+)\/(accept|decline)$/.exec(path);
  if (method === 'POST' && m) {
    const order = db.orders.find((o) => o.id === decodeURIComponent(m[1]));
    if (!order || order.fulfilment !== 'delivery') return fail(404, 'NOT_FOUND', 'Offer not found.');
    if (m[2] === 'decline') {
      db.declinedOffers = db.declinedOffers || {};
      db.declinedOffers[user.id] = [...new Set([...(db.declinedOffers[user.id] || []), order.id])];
      await save();
      return ok({ declined: true });
    }
    if (!me.online) return fail(409, 'OFFLINE', 'Go online to accept deliveries.');
    if (activeFor(db, user.id)) return fail(409, 'HAS_ACTIVE_DELIVERY', 'Finish your current delivery first.');
    if (order.status !== 'ready' || order.delivery) return fail(409, 'OFFER_TAKEN', 'This delivery is no longer available.');
    order.delivery = { partnerId: user.id, partnerName: user.fullName, assignedAt: new Date().toISOString(), earning: platformSettings(db).partnerPay, lastLocation: me.location || null };
    push(order, 'assigned');
    notify(db, order.userId, 'partner_assigned', { title: 'Delivery partner assigned', body: `${user.fullName} will deliver order ${order.orderNumber}.`, params: { number: order.orderNumber, partner: user.fullName }, data: { orderId: order.id } });
    if (!otpRecord(db, order.id)) await issueOtp(db, order); // orders placed before OTPs moved to checkout
    await save();
    return ok(assignment(db, order));
  }

  if (method === 'GET' && path === '/delivery/assignments/current') {
    const active = activeFor(db, user.id);
    return ok(active ? assignment(db, active) : null);
  }

  m = /^\/delivery\/assignments\/([^/]+)(\/pickup|\/deliver|\/release)?$/.exec(path);
  if (m) {
    const order = mine().find((o) => o.id === decodeURIComponent(m[1]));
    if (!order) return fail(404, 'NOT_FOUND', 'Delivery not found.');
    const a = assignment(db, order);
    if (method === 'GET' && !m[2]) return ok(a);
    if (method !== 'POST' || !m[2]) return null;
    const action = m[2].slice(1);
    if (!a.allowedActions.includes(action)) {
      return fail(409, 'INVALID_TRANSITION', 'This delivery has changed. Refresh to see the latest status.', { details: { status: order.status, allowedActions: a.allowedActions } });
    }

    if (action === 'pickup') {
      // Collection: only the assigned partner, only once, only after the store marked it ready.
      if (!order.statusHistory.some((h) => h.status === 'ready')) return fail(409, 'NOT_READY', 'The store has not marked this order ready for pickup yet.');
      order.delivery.pickedUpAt = new Date().toISOString();
      push(order, 'picked_up');
      push(order, 'out_for_delivery');
      notify(db, order.userId, 'out_for_delivery', { title: 'On the way', body: `${order.delivery.partnerName} is bringing order ${order.orderNumber}. Keep your delivery code ready.`, params: { number: order.orderNumber, partner: order.delivery.partnerName }, data: { orderId: order.id, route: 'DeliveryOtp' } });
      const owner = db.users.find((u) => u.storeId === order.store.id);
      notify(db, owner?.id, 'order_collected_by_partner', { title: 'Order collected', body: `${order.delivery.partnerName} collected order ${order.orderNumber}.`, params: { number: order.orderNumber, partner: order.delivery.partnerName }, data: { orderId: order.id } });
    }

    if (action === 'release') {
      const reason = String(body.reason || '').trim();
      if (reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Tell us why (3–200 characters).', { fieldErrors: { reason: 'Tell us why (3–200 characters).' } });
      delete order.delivery; // the customer's OTP stays: it belongs to the order, not the partner
      push(order, 'ready'); // back to the offer pool
      db.declinedOffers = db.declinedOffers || {};
      db.declinedOffers[user.id] = [...new Set([...(db.declinedOffers[user.id] || []), order.id])];
      await save();
      return ok({ released: true });
    }

    if (action === 'deliver') {
      const result = await verifyOtp(db, order, body.otp, user.id);
      if (!result.ok) {
        await save(); // a wrong try is counted even though nothing else changes
        const errors = {
          OTP_INVALID: [400, 'Incorrect OTP. Please try again.'],
          OTP_ATTEMPTS_EXCEEDED: [429, 'Too many incorrect OTPs. Call Apna Mart support to complete this delivery.'],
          OTP_EXPIRED: [410, 'This OTP has expired. Ask the customer to get a new OTP in their app.'],
          OTP_ALREADY_USED: [409, 'This OTP has already been used.'],
          OTP_NOT_AVAILABLE: [409, 'There is no delivery OTP for this order. Call Apna Mart support.'],
        };
        const [status, message] = errors[result.code];
        return fail(status, result.code, message, { details: { attemptsLeft: result.attemptsLeft ?? null } });
      }
      order.delivery.otpVerifiedAt = result.verifiedAt;
      order.delivery.deliveredBy = user.id;
      const cash = order.payment.status === 'paid' ? 0 : order.payment.amountDue ?? order.total;
      order.delivery.deliveredAt = new Date().toISOString();
      order.delivery.cashCollected = cash;
      order.completedAt = order.delivery.deliveredAt;
      order.payment = { ...order.payment, status: 'paid' };
      push(order, 'delivered');
      notify(db, order.userId, 'order_delivered', { title: 'Delivered', body: `Order ${order.orderNumber} was delivered.`, params: { number: order.orderNumber }, data: { orderId: order.id } });
    }

    await save();
    return ok(assignment(db, order));
  }

  if (method === 'GET' && path === '/delivery/history') {
    const done = mine()
      .filter((o) => o.status === 'delivered')
      .sort((x, y) => y.delivery.deliveredAt.localeCompare(x.delivery.deliveredAt));
    const weekAgo = new Date(now() - 6 * 86400000);
    weekAgo.setHours(0, 0, 0, 0);
    const week = done.filter((o) => new Date(o.delivery.deliveredAt) >= weekAgo);
    const sum = (list) => ({ deliveries: list.length, earnings: list.reduce((n, o) => n + (o.delivery.earning || 0), 0), cashCollected: list.reduce((n, o) => n + (o.delivery.cashCollected || 0), 0) });
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
    const items = done.slice((page - 1) * pageSize, page * pageSize).map((o) => ({
      orderId: o.id,
      orderNumber: o.orderNumber,
      storeName: o.store.name,
      dropArea: areaOf(o.address),
      deliveredAt: o.delivery.deliveredAt,
      earning: o.delivery.earning || 0,
      cashCollected: o.delivery.cashCollected || 0,
    }));
    return ok({ items, page, pageSize, total: done.length, hasMore: page * pageSize < done.length, summary: { today: sum(deliveredToday()), week: sum(week) } });
  }

  return null;
}

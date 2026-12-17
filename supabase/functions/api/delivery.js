// /delivery – partners: registration, availability, offers, the current delivery, history.
// Only approved partners; offers only while online with a recent position and only for ready orders
// within reach; one active delivery at a time; the first to accept wins; the customer's code is never sent here.
import { addDays, distanceMetres, fail, finitePoint, hashPassword, invalidField, iso, istDate, istTime, json, maskPhone, newId, notFound, ok, paged, paging, settings, sqlList, text } from './lib.js';
import { accountProblem, startVerification } from './auth.js';
import { notify } from './notifications.js';
import { WITH_PARTNER, advance, cashDue, loadOrder } from './orders.js';
import { attemptsLeft, issueOtp, otpRecord, verifyOtp } from './otp.js';
import { createUser, endSessions, requireRole } from './session.js';

const OFFER_RADIUS_M = 3000;
const LOCATION_MAX_AGE = "interval '10 minutes'";
const VEHICLES = ['bicycle', 'ebike', 'scooter', 'motorcycle'];
const NEEDS_NUMBER = ['scooter', 'motorcycle'];
const VEHICLE_NO_RE = /^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{4}$/;
const ACTIVE = sqlList(WITH_PARTNER);
const areaOf = (a) => [a?.area, a?.city].filter(Boolean).join(', ');

async function register(c) {
  const { db, body } = c;
  const v = body.vehicle || {};
  const number = text(v.number).toUpperCase();
  const extra = {};
  if (!VEHICLES.includes(v.type)) extra.vehicleType = 'Choose your vehicle.';
  if (NEEDS_NUMBER.includes(v.type) && !VEHICLE_NO_RE.test(number)) extra.vehicleNumber = 'Enter the registration number, e.g. TS09AB1234.';
  const problem = await accountProblem(db, body, extra);
  if (problem) return problem;
  const user = await createUser(db, { role: 'delivery', status: 'pending', fullName: text(body.fullName), username: text(body.username).toLowerCase(), phone: body.phone, passwordHash: await hashPassword(body.password) });
  await db.q('insert into app.partners (user_id, vehicle_type, vehicle_number) values ($1, $2, $3)', [user.id, v.type, number || null]);
  await db.q('insert into app.partner_applications (id, user_id, vehicle_type, vehicle_number) values ($1, $2, $3, $4)', [newId('app'), user.id, v.type, number || null]);
  return ok(await startVerification(c, { userId: user.id, phone: user.phone, purpose: 'signup' }), 201);
}

const activeFor = (db, userId, options) => loadOrder(db, `o.partner_id = $1 and o.status in (${ACTIVE})`, [userId], options);

async function assignment(db, o) {
  const customer = await db.one('select full_name, phone from app.users where id = $1', [o.user_id]);
  const step = o.status === 'assigned' ? 'to_store' : WITH_PARTNER.includes(o.status) ? 'to_customer' : o.status === 'delivered' ? 'delivered' : 'closed';
  return {
    orderId: o.id,
    orderNumber: o.order_number,
    status: o.status,
    step,
    store: { name: o.store_name, address: o.store_address, latitude: o.store_latitude, longitude: o.store_longitude },
    customer: { name: customer.full_name, phoneMasked: maskPhone(customer.phone), address: o.address, latitude: o.address?.latitude, longitude: o.address?.longitude, instructions: o.instructions },
    items: o.items.map((i) => ({ name: i.name, unitLabel: i.unitLabel, quantity: i.quantity })),
    itemCount: o.item_count,
    cashToCollect: cashDue(o),
    paymentLabel: o.payment.label,
    earning: o.partner_earning ?? 0,
    assignedAt: iso(o.assigned_at),
    pickedUpAt: iso(o.picked_up_at),
    deliveredAt: iso(o.delivered_at),
    otpAttemptsLeft: attemptsLeft(await otpRecord(db, o.id, 'delivery')), // never the code itself
    collectedAt: iso(o.picked_up_at),
    allowedActions: step === 'to_store' ? ['pickup', 'release'] : step === 'to_customer' ? ['deliver'] : [],
  };
}

/** Puts an assigned (not yet collected) order back in the offer pool. The customer's code stays. */
export const releaseAssignment = (db, o) => advance(db, o, 'ready', { partner_id: null, partner_name: null, partner_earning: null, assigned_at: null, last_location: null });

/** Totals of a partner's delivered orders since `sinceIso`. */
const totals = async (db, userId, sinceIso) => {
  const t = await db.one(
    `select count(*)::int as deliveries, coalesce(sum(partner_earning), 0)::float8 as earnings, coalesce(sum(cash_collected), 0)::float8 as "cashCollected"
     from app.orders where partner_id = $1 and status = 'delivered' and delivered_at >= $2`,
    [userId, sinceIso]
  );
  return { deliveries: t.deliveries, earnings: t.earnings, cashCollected: t.cashCollected };
};
const today = () => istTime(istDate(), '00:00').toISOString();

async function offers(db, user, me) {
  if (user.status === 'suspended') return ok({ items: [], reason: 'SUSPENDED' });
  if (!me.online || !me.has_location) return ok({ items: [], reason: me.online ? 'NO_LOCATION' : 'OFFLINE' });
  const { partnerPay } = await settings(db);
  const rows = await db.q(
    `select x.* from (
       select o.id, o.order_number, o.store_name, o.store_address, o.item_count, o.total::float8 as total, o.payment, o.address, s.latitude, s.longitude,
         app.distance_m($2::float8, $3::float8, s.latitude, s.longitude) as away,
         (select max(h.created_at) from app.order_status_history h where h.order_id = o.id and h.status = 'ready') as ready_at
       from app.orders o join app.stores s on s.id = o.store_id
       where o.status = 'ready' and o.partner_id is null and o.fulfilment = 'delivery'
         and not exists (select 1 from app.declined_offers d where d.user_id = $1 and d.order_id = o.id)
     ) x where x.away <= ${OFFER_RADIUS_M} order by x.away, x.ready_at limit 50`,
    [user.id, me.latitude, me.longitude]
  );
  return ok({
    items: rows.map((o) => ({
      orderId: o.id,
      orderNumber: o.order_number,
      store: { name: o.store_name, address: o.store_address, distanceFromYouMetres: Math.round(o.away) },
      dropArea: areaOf(o.address),
      tripDistanceMetres: o.address ? Math.round(distanceMetres(o, o.address)) : null,
      itemCount: o.item_count,
      cashToCollect: cashDue(o),
      earning: partnerPay,
      readyAt: iso(o.ready_at),
    })),
    reason: null,
  });
}

async function answerOffer(c, user, me, orderId, answer) {
  const { db } = c;
  // The row lock makes "first to accept wins" hold even when two partners tap at the same moment.
  const o = await loadOrder(db, "o.id = $1 and o.fulfilment = 'delivery'", [orderId], { lock: true });
  if (!o) return notFound('Offer not found.');
  if (answer === 'decline') {
    await db.q('insert into app.declined_offers (user_id, order_id) values ($1, $2) on conflict do nothing', [user.id, o.id]);
    return ok({ declined: true });
  }
  if (!me.online) return fail(409, 'OFFLINE', 'Go online to accept deliveries.');
  if (await activeFor(db, user.id)) return fail(409, 'HAS_ACTIVE_DELIVERY', 'Finish your current delivery first.');
  if (o.status !== 'ready' || o.partner_id) return fail(409, 'OFFER_TAKEN', 'This delivery is no longer available.');
  const { partnerPay } = await settings(db);
  const taken = await advance(db, o, 'assigned', { partner_id: user.id, partner_name: user.full_name, partner_earning: partnerPay, assigned_at: new Date().toISOString(), last_location: lastLocation(me) });
  if (!(await otpRecord(db, o.id, 'delivery'))) await issueOtp(c, o, 'delivery');
  await notify(db, o.user_id, 'partner_assigned', { title: 'Delivery partner assigned', body: `${user.full_name} will deliver order ${o.order_number}.`, params: { number: o.order_number, partner: user.full_name }, data: { orderId: o.id } });
  return ok(await assignment(db, taken));
}
const lastLocation = (me) => (me.location_at ? { latitude: me.latitude, longitude: me.longitude, accuracy: me.accuracy, at: iso(me.location_at) } : null);

const OTP_ERRORS = {
  OTP_INVALID: [400, 'Incorrect OTP. Please try again.'],
  OTP_ATTEMPTS_EXCEEDED: [429, 'Too many incorrect OTPs. Call Apna Mart support to complete this delivery.'],
  OTP_EXPIRED: [410, 'This OTP has expired. Ask the customer to get a new OTP in their app.'],
  OTP_ALREADY_USED: [409, 'This OTP has already been used.'],
  OTP_NOT_AVAILABLE: [409, 'There is no delivery OTP for this order. Call Apna Mart support.'],
};

async function act(c, user, o, action) {
  const { db, body } = c;
  const now = new Date().toISOString();
  const params = { number: o.order_number, partner: o.partner_name };

  if (action === 'pickup') {
    await advance(db, o, 'picked_up', { picked_up_at: now });
    const out = await advance(db, o, 'out_for_delivery');
    await notify(db, o.user_id, 'out_for_delivery', { title: 'On the way', body: `${o.partner_name} is bringing order ${o.order_number}. Keep your delivery code ready.`, params, data: { orderId: o.id, route: 'DeliveryOtp' } });
    await notify(db, o.store_owner_id, 'order_collected_by_partner', { title: 'Order collected', body: `${o.partner_name} collected order ${o.order_number}.`, params, data: { orderId: o.id } });
    return ok(await assignment(db, out));
  }
  if (action === 'release') {
    if (text(body.reason).length < 3) return invalidField('reason', 'Tell us why (3–200 characters).');
    await releaseAssignment(db, o);
    await db.q('insert into app.declined_offers (user_id, order_id) values ($1, $2) on conflict do nothing', [user.id, o.id]);
    return ok({ released: true });
  }
  const result = await verifyOtp(db, o.id, 'delivery', body.otp, user.id);
  if (!result.ok) {
    const [status, message] = OTP_ERRORS[result.code];
    return fail(status, result.code, message, { details: { attemptsLeft: result.attemptsLeft ?? null } });
  }
  const done = await advance(db, o, 'delivered', { otp_verified_at: now, delivered_at: now, completed_at: now, cash_collected: cashDue(o), payment: { ...o.payment, status: 'paid' } });
  await notify(db, o.user_id, 'order_delivered', { title: 'Delivered', body: `Order ${o.order_number} was delivered.`, params: { number: o.order_number }, data: { orderId: o.id } });
  const response = ok(await assignment(db, done));
  if (user.status === 'suspended') {
    // The last order this suspended partner was carrying is done: nothing more to do here.
    await db.q('update app.partners set online = false, latitude = null, longitude = null, accuracy = null, location_at = null where user_id = $1', [user.id]);
    await endSessions(db, user.id);
  }
  return response;
}

export async function handleDelivery(c) {
  const { db, method, path, body, query } = c;
  if (!path.startsWith('/delivery')) return null;
  if (method === 'POST' && path === '/delivery/register') return register(c);

  const user = await requireRole(c, 'delivery', 'Only delivery partners can do this.');
  if (!['active', 'suspended'].includes(user.status)) return fail(403, 'NOT_APPROVED', 'Your account is waiting for approval.');
  const me = (await db.one(`select *, coalesce(location_at > now() - ${LOCATION_MAX_AGE}, false) as has_location from app.partners where user_id = $1`, [user.id])) || { online: false, has_location: false };

  if (method === 'GET' && path === '/delivery/me') {
    const { partnerPay } = await settings(db);
    return ok({ online: me.online, vehicle: { type: me.vehicle_type ?? null, number: me.vehicle_number ?? null }, lastLocationAt: iso(me.location_at), payPerDelivery: partnerPay });
  }
  if (method === 'PATCH' && path === '/delivery/status') {
    const online = Boolean(body.online);
    if (!online && (await activeFor(db, user.id))) return fail(409, 'HAS_ACTIVE_DELIVERY', 'Finish your current delivery before going offline.');
    await db.q('insert into app.partners (user_id, online) values ($1, $2) on conflict (user_id) do update set online = excluded.online', [user.id, online]);
    if (!online) await db.q('update app.partners set latitude = null, longitude = null, accuracy = null, location_at = null where user_id = $1', [user.id]); // stop sharing
    return ok({ online });
  }
  if (method === 'POST' && path === '/delivery/location') {
    if (!me.online) return fail(409, 'OFFLINE', 'Go online to share your location.');
    if (!finitePoint(body)) return fail(400, 'VALIDATION_ERROR', 'latitude and longitude are required.');
    const at = new Date().toISOString();
    const accuracy = Number.isFinite(body.accuracy) ? body.accuracy : null;
    await db.q('update app.partners set latitude = $2, longitude = $3, accuracy = $4, location_at = $5 where user_id = $1', [user.id, body.latitude, body.longitude, accuracy, at]);
    await db.q(`update app.orders set last_location = $2::text::jsonb where partner_id = $1 and status in (${ACTIVE})`, [user.id, json({ latitude: body.latitude, longitude: body.longitude, accuracy, at })]);
    return ok({ received: true });
  }
  if (method === 'GET' && path === '/delivery/dashboard') {
    const active = await activeFor(db, user.id);
    return ok({ online: me.online, hasLocation: me.has_location, today: await totals(db, user.id, today()), active: active ? await assignment(db, active) : null });
  }
  if (method === 'GET' && path === '/delivery/offers') return offers(db, user, me);
  let m = /^\/delivery\/offers\/([^/]+)\/(accept|decline)$/.exec(path);
  if (method === 'POST' && m) return answerOffer(c, user, me, decodeURIComponent(m[1]), m[2]);

  if (method === 'GET' && path === '/delivery/assignments/current') {
    const active = await activeFor(db, user.id);
    return ok(active ? await assignment(db, active) : null);
  }
  m = /^\/delivery\/assignments\/([^/]+)(?:\/(pickup|deliver|release))?$/.exec(path);
  if (m) {
    const o = await loadOrder(db, 'o.id = $1 and o.partner_id = $2', [decodeURIComponent(m[1]), user.id], { lock: method === 'POST' });
    if (!o) return notFound('Delivery not found.');
    const a = await assignment(db, o);
    if (method === 'GET' && !m[2]) return ok(a);
    if (method !== 'POST' || !m[2]) return null;
    if (!a.allowedActions.includes(m[2])) {
      return fail(409, 'INVALID_TRANSITION', 'This delivery has changed. Refresh to see the latest status.', { details: { status: o.status, allowedActions: a.allowedActions } });
    }
    return act(c, user, o, m[2]);
  }

  if (method === 'GET' && path === '/delivery/history') {
    const page = paging(query);
    const rows = await db.q(
      `select id, order_number, store_name, address, delivered_at, partner_earning, cash_collected::float8 as cash, count(*) over () as total
       from app.orders where partner_id = $1 and status = 'delivered' order by delivered_at desc, id limit ${page.pageSize} offset ${page.offset}`,
      [user.id]
    );
    const list = paged(rows, page, (o) => ({ orderId: o.id, orderNumber: o.order_number, storeName: o.store_name, dropArea: areaOf(o.address), deliveredAt: iso(o.delivered_at), earning: o.partner_earning || 0, cashCollected: o.cash || 0 }));
    const week = istTime(addDays(istDate(), -6), '00:00').toISOString();
    return ok({ ...list, summary: { today: await totals(db, user.id, today()), week: await totals(db, user.id, week) } });
  }
  return null;
}

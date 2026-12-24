// /admin people: customers, shopkeepers and delivery partners – lists, profiles, suspend / reactivate.
// Suspension is enforced by the database-backed session check and app.store_status, not by the app's UI.
import { ACTIVE_STATUSES, COMPLETED_STATUSES, audit, fail, invalidField, iso, like, maskPhone, notFound, ok, paged, paging, params, sqlList, text } from './lib.js';
import { hoursLabel } from './catalog.js';
import { releaseAssignment } from './delivery.js';
import { notify } from './notifications.js';
import { closeOrder, loadOrder } from './orders.js';
import { approvalStatus, endSessions } from './session.js';

const COMPLETED = sqlList(COMPLETED_STATUSES);
const OPEN = sqlList(ACTIVE_STATUSES);
const ROLES = { '/admin/customers': 'customer', '/admin/partners': 'delivery', '/admin/shopkeepers': 'shopkeeper' };
export const STORE_SUSPENDED = 'The store is not available on Apna Mart right now.';

// ---------------------------------------------------------------- orders in admin lists
export const orderRow = (o) => ({
  id: o.id,
  orderNumber: o.order_number,
  status: o.status,
  fulfilment: o.fulfilment,
  placedAt: iso(o.placed_at),
  total: Number(o.total),
  itemCount: o.item_count,
  storeId: String(o.store_id),
  storeName: o.store_name,
  customerName: o.customer_name,
  partnerName: o.partner_name,
});
/** `where` is our own SQL; unpaid orders never appear. */
export async function listOrders(db, where, values, query = {}, size = 20) {
  const page = paging(query, { size, max: 100 });
  const rows = await db.q(
    `select o.id, o.order_number, o.status, o.fulfilment, o.placed_at, o.total, o.item_count, o.store_id, o.store_name, o.partner_name, u.full_name as customer_name, count(*) over () as total_rows
     from app.orders o join app.users u on u.id = o.user_id where not o.unpaid and ${where} order by o.placed_at desc, o.id desc limit ${page.pageSize} offset ${page.offset}`,
    values
  );
  return paged(rows, page, orderRow);
}
/** The orders a person took part in: placed, sold or delivered. */
const ordersOf = (u) => (u.role === 'delivery' ? ['o.partner_id = $1', [u.id]] : u.role === 'shopkeeper' ? ['o.store_id = $1', [u.store_id ?? 0]] : ['o.user_id = $1', [u.id]]);

// ---------------------------------------------------------------- people
// Figures are only worked out for the rows on the page (lateral joins after the limit).
const STATS = `
  left join lateral (select count(*)::int as orders, coalesce(sum(o.total) filter (where o.status in (${COMPLETED})), 0)::float8 as spent, max(o.placed_at) as last_order_at,
      count(*) filter (where o.status in ('cancelled', 'rejected'))::int as cancelled
    from app.orders o where o.user_id = u.id and not o.unpaid and u.role = 'customer') c on true
  left join lateral (select count(*) filter (where o.status = 'delivered')::int as deliveries, bool_or(o.status in ('assigned', 'picked_up', 'out_for_delivery')) as busy
    from app.orders o where o.partner_id = u.id and u.role = 'delivery') d on true
  left join app.partners p on p.user_id = u.id
  left join app.store_status s on s.owner_id = u.id
  left join lateral (select count(distinct l.family_id)::int as products from app.listings l where l.store_id = s.id and not l.is_removed) sp on true
  left join lateral (select count(*)::int as store_orders, coalesce(sum(o.total) filter (where o.status in (${COMPLETED})), 0)::float8 as sales
    from app.orders o where o.store_id = s.id and not o.unpaid) so on true`;
const FIELDS = `u.*, c.orders, c.spent, c.last_order_at, c.cancelled, d.deliveries, d.busy, p.online, p.vehicle_type, p.vehicle_number, (p.location_at > now() - interval '10 minutes') as has_location,
  s.id as store_id, s.name as store_name, s.category as store_category, s.address as store_address, s.hours as store_hours, s.is_active as store_active, s.is_live, s.availability,
  s.service_radius_metres, s.radius_metres, sp.products, so.store_orders, so.sales`;

/** Can this partner be given a delivery right now? */
function partnerState(r) {
  if (r.status !== 'active') return 'not_eligible';
  if (r.busy) return 'delivering';
  return r.online && r.has_location ? 'available' : 'offline';
}

const personRow = (r) => ({
  id: r.id,
  name: r.full_name,
  username: r.username,
  phoneMasked: maskPhone(r.phone),
  role: r.role,
  status: r.status,
  approvalStatus: approvalStatus(r),
  suspended: r.status === 'suspended',
  suspendReason: r.status === 'suspended' ? r.status_reason : null,
  createdAt: iso(r.created_at),
  orders: r.role === 'shopkeeper' ? r.store_orders : r.orders,
  spent: r.spent,
  vehicle: r.vehicle_type ? { type: r.vehicle_type, number: r.vehicle_number } : null,
  online: r.role === 'delivery' ? Boolean(r.online) : null,
  deliveries: r.deliveries,
  deliveryState: r.role === 'delivery' ? partnerState(r) : null,
  store: r.store_id
    ? {
        id: String(r.store_id),
        name: r.store_name,
        category: r.store_category,
        address: r.store_address,
        hoursLabel: hoursLabel(r.store_hours),
        isActive: r.store_active,
        isLive: r.is_live, // customers can see and buy from it
        availability: r.availability,
        serviceRadiusMetres: r.service_radius_metres,
        effectiveRadiusMetres: r.radius_metres,
        products: r.products,
        sales: r.sales,
      }
    : null,
});
const loadPerson = (db, id) => db.one(`select ${FIELDS} from app.users u ${STATS} where u.id = $1`, [id]);

async function listPeople(db, role, query) {
  const p = params(role);
  const page = paging(query, { size: 25, max: 100 });
  const where = ['u.role = $1', 'u.deleted_at is null'];
  if (['pending', 'active', 'suspended', 'rejected'].includes(query.status)) where.push(`u.status = ${p.add(query.status)}`);
  const q = text(query.q).slice(0, 60);
  if (q) {
    const term = p.add(like(q));
    const digits = q.replace(/\D/g, '');
    const phone = digits.length >= 3 ? `or u.phone like ${p.add(`%${digits}%`)}` : '';
    const store = role === 'shopkeeper' ? `or exists (select 1 from app.stores x where x.owner_id = u.id and x.name ilike ${term})` : '';
    where.push(`(u.full_name ilike ${term} or u.username ilike ${term} ${phone} ${store})`);
  }
  const order = query.sort === 'newest' ? 'created_at desc, id' : 'lower(full_name), id';
  const rows = await db.q(
    `select ${FIELDS}, u.total_rows from (select u.*, count(*) over () as total_rows from app.users u where ${where.join(' and ')} order by ${order} limit ${page.pageSize} offset ${page.offset}) u ${STATS}
     order by ${order.replace('created_at', 'u.created_at').replace('full_name', 'u.full_name').replace(/\bid$/, 'u.id')}`,
    p.values
  );
  return paged(rows, page, personRow);
}

async function personDetail(db, id) {
  const r = await loadPerson(db, id);
  const [where, values] = ordersOf(r);
  const history = await db.q('select h.*, a.full_name as by_name from app.account_status_history h left join app.users a on a.id = h.changed_by where h.user_id = $1 order by h.id desc limit 50', [id]);
  const application =
    r.role === 'shopkeeper'
      ? await db.one('select id, reference, status, submitted_at, decided_at from app.store_applications where user_id = $1 order by submitted_at desc limit 1', [id])
      : r.role === 'delivery'
        ? await db.one('select id, null as reference, status, submitted_at, decided_at from app.partner_applications where user_id = $1 order by submitted_at desc limit 1', [id])
        : null;
  return {
    ...personRow(r),
    phone: r.phone,
    phoneVerified: r.phone_verified,
    email: r.email,
    mustChangePassword: r.must_change_password,
    lastLoginAt: iso(r.last_login_at),
    statusReason: r.status_reason,
    statusChangedAt: iso(r.status_changed_at),
    activity: r.role === 'customer' ? { lastOrderAt: iso(r.last_order_at), cancelledOrders: r.cancelled, savedAddresses: (await db.one('select count(*)::int as n from app.addresses where user_id = $1', [id])).n } : null,
    application: application && { id: application.id, reference: application.reference, status: application.status, submittedAt: iso(application.submitted_at), decidedAt: iso(application.decided_at) },
    history: history.map((h) => ({ id: String(h.id), from: h.from_status, to: h.to_status, reason: h.reason, at: iso(h.created_at), by: h.by_name })),
    recentOrders: (await listOrders(db, where, values, {}, 10)).items,
    // A suspended shop's or partner's unfinished orders: someone has to see them through or cancel them.
    openOrders: r.status === 'suspended' && r.role !== 'customer' ? (await listOrders(db, `${where} and o.status in (${OPEN})`, values, {}, 20)).items : [],
  };
}

// ---------------------------------------------------------------- suspend / reactivate
/** New orders the shop can no longer accept are cancelled (and refunded); accepted ones are kept. */
async function suspendShopkeeper(db, u) {
  const waiting = await db.q("select id from app.orders where store_id = $1 and status in ('pending_payment', 'placed') order by id for update", [u.store_id ?? 0]);
  for (const { id } of waiting) {
    const o = await loadOrder(db, 'o.id = $1', [id]);
    const unpaid = o.status === 'pending_payment';
    await closeOrder(db, unpaid ? { ...o, payment: { ...o.payment, status: 'cancelled' } } : o, 'cancelled', { reason: STORE_SUSPENDED, by: 'admin' });
    await notify(db, o.user_id, 'order_cancelled_admin', { title: 'Order cancelled', body: STORE_SUSPENDED, params: { number: o.order_number, reason: STORE_SUSPENDED }, data: { orderId: o.id } });
  }
  await endSessions(db, u.id);
}

/** An order not collected yet goes back to other partners; one already in hand is finished first. */
async function suspendPartner(db, u) {
  const o = await loadOrder(db, "o.partner_id = $1 and o.status in ('assigned', 'picked_up', 'out_for_delivery')", [u.id], { lock: true });
  if (o && o.status !== 'assigned') return; // keeps a delivery-only session until this order is delivered
  if (o) await releaseAssignment(db, o);
  await db.q('update app.partners set online = false, latitude = null, longitude = null, accuracy = null, location_at = null where user_id = $1', [u.id]);
  await endSessions(db, u.id);
}

async function setSuspended(c, admin, u) {
  const { db, body } = c;
  if (u.role === 'admin') return fail(403, 'FORBIDDEN', 'Admin accounts can’t be suspended here.');
  if (u.deleted_at) return fail(409, 'INVALID_STATUS', 'This customer deleted their account.');
  if (typeof body.suspended !== 'boolean') return fail(400, 'VALIDATION_ERROR', 'suspended must be true or false.');
  const next = body.suspended ? 'suspended' : 'active';
  if (u.status === next) return ok(await personDetail(db, u.id)); // tapped twice
  if (!['active', 'suspended'].includes(u.status)) return fail(409, 'INVALID_STATUS', 'Only approved accounts can be suspended or reactivated. Decide the application first.', { details: { status: u.status } });
  const reason = text(body.reason);
  if (body.suspended && (reason.length < 3 || reason.length > 300)) return invalidField('reason', 'Give a reason (3–300 characters).');
  if (reason.length > 300) return invalidField('reason', 'Keep the reason under 300 characters.');

  await db.q('update app.users set status = $2, status_reason = $3, status_changed_at = now() where id = $1', [u.id, next, body.suspended ? reason : null]);
  await db.q('insert into app.account_status_history (user_id, from_status, to_status, reason, changed_by) values ($1, $2, $3, $4, $5)', [u.id, u.status, next, reason || null, admin.id]);
  if (body.suspended) {
    await notify(db, u.id, 'account_suspended', { title: 'Account suspended', body: reason, params: { reason } });
    if (u.role === 'shopkeeper') await suspendShopkeeper(db, u);
    else if (u.role === 'delivery') await suspendPartner(db, u);
    else await endSessions(db, u.id); // a customer's orders already placed are still delivered
  }
  await audit(db, admin.id, body.suspended ? 'account_suspend' : 'account_reactivate', 'user', u.id, { reason: reason || null });
  return ok(await personDetail(db, u.id));
}

export async function handleAccounts(c, admin) {
  const { db, method, path, query } = c;
  if (method === 'GET' && ROLES[path]) return ok(await listPeople(db, ROLES[path], query));
  const m = /^\/admin\/users\/([^/]+)(?:\/(suspend|orders))?$/.exec(path);
  if (!m) return null;
  const id = decodeURIComponent(m[1]);
  if (method === 'POST') await db.q('select 1 from app.users where id = $1 for update', [id]);
  const u = await db.one('select u.*, s.id as store_id from app.users u left join app.stores s on s.owner_id = u.id where u.id = $1', [id]);
  if (!u) return notFound('User not found.');
  if (method === 'GET' && !m[2]) return ok(await personDetail(db, u.id));
  if (method === 'GET' && m[2] === 'orders') {
    const [where, values] = ordersOf(u);
    return ok(await listOrders(db, where, values, query));
  }
  return method === 'POST' && m[2] === 'suspend' ? setSuspended(c, admin, u) : null;
}

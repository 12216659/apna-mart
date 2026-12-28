// /admin – everything here is for signed-in administrators only (checked once, in handleAdmin).
import { ACTIVE_STATUSES, CANCELLED_STATUSES, COMPLETED_STATUSES, TZ, audit, dateRange, fail, invalid, invalidField, iso, json, like, maskPhone, newId, notFound, ok, paged, paging, params, settings, sqlList, text, uploadImage, storeKey, validImageUrl } from './lib.js';
import { handleAccounts, listOrders } from './accounts.js';
import { handleAdminApplications, listApplications } from './applications.js';
import { LISTING, SERVICE_RANGE_OPTIONS, hoursLabel, stockStatus } from './catalog.js';
import { notify } from './notifications.js';
import { closeOrder, loadOrder, orderView } from './orders.js';
import { handleAdminRange } from './range.js';
import { SAME_SIZE, familyOf, productDetailProblems, saveProductDetails, sizeNameTaken } from './shop.js';
import { requireRole } from './session.js';
import { handleAdminSupport } from './support.js';

const COMPLETED = sqlList(COMPLETED_STATUSES);
const CANCELLED = sqlList(CANCELLED_STATUSES);
const CANCELLABLE = ACTIVE_STATUSES.filter((s) => !['picked_up', 'out_for_delivery'].includes(s));
const REASON = 'Give a reason (3–300 characters).';
const goodReason = (reason) => reason.length >= 3 && reason.length <= 300;

// ---------------------------------------------------------------- refunds (sent by payments.js)
/** Paid orders whose money has to go back and that wait for an admin, oldest first. */
const refundsToApprove = async (db) =>
  (await db.q(
    `select o.id, o.order_number, o.store_name, u.full_name, sum(a.amount)::float8 / 100 as amount, min(a.refund_requested_at) as since, bool_or(a.refund_status = 'failed') as failed
     from app.payment_attempts a join app.orders o on o.id = a.order_id join app.users u on u.id = o.user_id
     where a.refund_status in ('requested', 'failed') group by o.id, u.full_name order by since limit 10`
  )).map((r) => ({ orderId: r.id, orderNumber: r.order_number, storeName: r.store_name, customerName: r.full_name, amount: r.amount, requestedAt: iso(r.since), failed: r.failed }));

/** What happened to the money of one order that has to go back; null when nothing does. */
async function refundView(c, orderId) {
  const rows = await c.db.q('select amount, refund_status, refund_error, refund_requested_at, refunded_at from app.payment_attempts where order_id = $1 and refund_status is not null', [orderId]);
  const status = ['failed', 'requested', 'processing', 'done'].find((s) => rows.some((r) => r.refund_status === s));
  if (!status) return null;
  const now = rows.filter((r) => r.refund_status === status);
  return {
    status,
    amount: now.reduce((n, r) => n + Number(r.amount), 0) / 100,
    error: now.find((r) => r.refund_error)?.refund_error ?? null,
    requestedAt: iso(now[0].refund_requested_at),
    refundedAt: iso(now[0].refunded_at),
    canRefund: Boolean(c.gateway) && (status === 'failed' || status === 'requested'),
  };
}

// ---------------------------------------------------------------- dashboard
async function dashboard(db) {
  const u = await db.one(`
    select count(*)::int as total, count(*) filter (where status = 'active')::int as active, count(*) filter (where status = 'suspended')::int as suspended,
      count(*) filter (where role = 'customer')::int as customers,
      count(*) filter (where role = 'shopkeeper' and status in ('active', 'suspended'))::int as shopkeepers,
      count(*) filter (where role = 'delivery' and status in ('active', 'suspended'))::int as partners,
      count(*) filter (where role = 'delivery' and status = 'active')::int as partners_active
    from app.users where role <> 'admin' and deleted_at is null`);
  const x = await db.one(`
    select (select count(*)::int from app.store_status) as stores, (select count(*)::int from app.store_status where is_live) as stores_active,
      (select count(distinct coalesce(variant_group_id, id))::int from app.products where deleted_at is null) as products, (select count(distinct coalesce(variant_group_id, id))::int from app.products where deleted_at is null and blocked_at is not null) as products_blocked,
      (select count(*)::int from app.store_applications where status in ('pending', 'under_review')) as store_apps,
      (select count(*)::int from app.partner_applications where status = 'pending') as partner_apps,
      (select count(*)::int from app.range_requests where status = 'pending') as range_requests,
      (select count(distinct order_id)::int from app.payment_attempts where refund_status in ('requested', 'failed')) as refunds`);
  return ok({
    stats: {
      users: { total: u.total, active: u.active, suspended: u.suspended },
      customers: u.customers,
      shopkeepers: u.shopkeepers,
      stores: { total: x.stores, active: x.stores_active, suspended: x.stores - x.stores_active },
      partners: { total: u.partners, active: u.partners_active },
      products: { total: x.products, blocked: x.products_blocked },
    },
    pending: { stores: x.store_apps, partners: x.partner_apps, rangeRequests: x.range_requests, refunds: x.refunds },
    refunds: await refundsToApprove(db),
    queue: (await listApplications(db, { status: 'open' }, 10)).items,
  });
}

/** Swaps a row with its neighbour and renumbers the list (categories). */
async function move(db, table, id, direction) {
  const list = (await db.q(`select id from ${table} order by sort_order, id for update`)).map((r) => r.id);
  const i = list.indexOf(id);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i >= 0 && j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
  await db.q(`update ${table} t set sort_order = x.n from (select value as id, ordinality::int as n from jsonb_array_elements_text($1::text::jsonb) with ordinality) x where t.id = x.id and t.sort_order <> x.n`, [json(list)]);
}

// ---------------------------------------------------------------- products
const DUPLICATE = `exists (select 1 from app.products d where d.id <> p.id and d.deleted_at is null and coalesce(d.variant_group_id, d.id) <> coalesce(p.variant_group_id, p.id) and lower(d.name) = lower(p.name) and lower(d.unit_label) = lower(p.unit_label))`;
/** A product sold in several sizes is listed once, as its first size. */
const FIRST_SIZE = `(p.variant_group_id is null or p.id = (select v.id from app.products v where (v.variant_group_id = p.variant_group_id or v.id = p.variant_group_id) and v.deleted_at is null order by v.variant_position, v.id limit 1))`;
const productRow = (p) => ({
  productId: p.id,
  name: p.name,
  brand: p.brand,
  unitLabel: p.unit_label,
  imageUrl: p.image_url,
  mrp: p.mrp,
  categoryId: p.category_id,
  categoryName: p.category_name,
  isCustom: p.is_custom,
  storeName: p.owner_store_name,
  sizesCount: p.sizes_count > 1 ? p.sizes_count : 0, // 0 = sold in one size
  storesCount: p.stores_count,
  minPrice: p.min_price,
  maxPrice: p.max_price,
  stock: p.stock,
  possibleDuplicate: p.is_duplicate,
  blocked: p.blocked_at != null,
  blockReason: p.blocked_reason,
});
/** Products with prices and stock across stores (or in one store, when `storeParam` is set). */
const productQuery = (where, storeParam, tail = '') => `
  select p.*, p.mrp::float8 as mrp, c.name as category_name, p.owner_store_id is not null as is_custom, os.name as owner_store_name, ${DUPLICATE} as is_duplicate, sp.*
  from (select p.*, count(*) over () as total_rows from app.products p join app.categories c on c.id = p.category_id left join app.stores os on os.id = p.owner_store_id where ${where} ${tail}) p
  join app.categories c on c.id = p.category_id left join app.stores os on os.id = p.owner_store_id
  left join lateral (select count(distinct v.id)::int as sizes_count, count(distinct x.store_id)::int as stores_count, min(x.price)::float8 as min_price, max(x.price)::float8 as max_price, coalesce(sum(x.stock), 0)::int as stock
    from app.store_products x join app.products v on v.id = x.product_id
    where (v.id = coalesce(p.variant_group_id, p.id) or v.variant_group_id = coalesce(p.variant_group_id, p.id)) and v.deleted_at is null and x.deleted_at is null ${storeParam ? `and x.store_id = ${storeParam}` : ''}) sp on true
  order by is_custom desc, lower(p.name), p.id`;

async function listProducts(db, query) {
  const p = params();
  const page = paging(query, { size: 25, max: 100 });
  const where = ['p.deleted_at is null', FIRST_SIZE];
  const storeParam = query.storeId ? p.add(storeKey(query.storeId)) : null;
  if (storeParam) where.push(`exists (select 1 from app.store_products x join app.products v on v.id = x.product_id where coalesce(v.variant_group_id, v.id) = coalesce(p.variant_group_id, p.id) and v.deleted_at is null and x.store_id = ${storeParam} and x.deleted_at is null)`);
  if (query.categoryId) where.push(`p.category_id = ${p.add(query.categoryId)}`);
  if (query.source === 'shop') where.push('p.owner_store_id is not null');
  if (query.source === 'catalogue') where.push('p.owner_store_id is null');
  if (query.status === 'blocked') where.push('p.blocked_at is not null');
  if (query.status === 'active') where.push('p.blocked_at is null');
  if (query.status === 'duplicate') where.push(DUPLICATE);
  const q = text(query.q).slice(0, 60);
  if (q) {
    const term = p.add(like(q));
    where.push(`(p.name ilike ${term} or p.brand ilike ${term} or os.name ilike ${term})`);
  }
  const rows = await db.q(productQuery(where.join(' and '), storeParam, `order by (p.owner_store_id is not null) desc, lower(p.name), p.id limit ${page.pageSize} offset ${page.offset}`), p.values);
  return ok(paged(rows, page, productRow));
}

async function productDetail(db, id) {
  const p = await db.one(productQuery('p.id = $1 and p.deleted_at is null', null), [id]);
  if (!p) return null;
  const listings = await db.q(`select ${LISTING}, v.unit_label as product_unit, s.is_live from app.listings l join app.products v on v.id = l.product_id join app.store_status s on s.id = l.store_id where l.family_id = $1 and not l.is_removed order by lower(s.name), l.variant_position, l.id`, [p.variant_group_id || p.id]);
  const stores = listings.filter((l, i) => listings.findIndex((x) => x.store_id === l.store_id) === i);
  // One entry per size: a catalogue size is sold by many shops, one that a shop added only by that shop (`storeName`).
  const sizes = [...new Set(listings.map((l) => l.product_id))]
    .map((productId) => listings.filter((l) => l.product_id === productId))
    .sort(([a], [b]) => Boolean(a.variant_group_id) - Boolean(b.variant_group_id)); // the catalogue's own size first
  return {
    ...productRow(p),
    description: p.description,
    subcategory: p.subcategory,
    createdAt: iso(p.created_at),
    blockedAt: iso(p.blocked_at),
    stores: stores.map((l) => {
      const own = listings.filter((x) => x.store_id === l.store_id);
      const stock = own.reduce((n, x) => n + x.stock, 0);
      return { storeId: String(l.store_id), storeName: l.store_name, storeIsLive: l.is_live, price: Math.min(...own.map((x) => x.price)), mrp: l.mrp, stock, stockStatus: stockStatus(stock), isActive: own.some((x) => x.is_active), sizesCount: own.length > 1 ? own.length : 0 };
    }),
    sizes: sizes.length > 1 ? sizes.map((sold) => {
      const [l] = sold;
      const stock = sold.reduce((n, x) => n + x.stock, 0);
      return { productId: l.product_id, unitLabel: l.product_unit, price: Math.min(...sold.map((x) => x.price)), mrp: l.mrp, stock, stockStatus: stockStatus(stock), isActive: sold.some((x) => x.is_active), storeName: l.variant_group_id && !l.is_custom ? l.store_name : null };
    }) : [],
  };
}

async function handleProducts(c, admin) {
  const { db, method, path, body, query } = c;
  if (method === 'GET' && path === '/admin/products') return listProducts(db, query);
  const m = /^\/admin\/products\/([^/]+)(?:\/(block|remove))?$/.exec(path);
  if (!m) return null;
  const id = decodeURIComponent(m[1]);
  const p = await productDetail(db, id);
  if (!p) return notFound('Product not found.');
  if (method === 'GET' && !m[2]) return ok(p);
  if (method === 'PATCH' && !m[2]) {
    const e = await productDetailProblems(db, body, { creating: false });
    if ('mrp' in body && !(Number.isFinite(body.mrp) && body.mrp > 0 && body.mrp <= 100000)) e.mrp = 'Enter a valid MRP.';
    if (!e.unitLabel && 'unitLabel' in body && (await sizeNameTaken(db, id, body.unitLabel))) e.unitLabel = SAME_SIZE;
    if (Object.keys(e).length) return invalid(e);
    const { unitLabel: _unit, mrp: _mrp, ...shared } = body; // pack size and MRP belong to the size itself, the rest to every size
    await saveProductDetails(db, id, body, ['unitLabel', 'mrp']);
    // A shop-added product is sold by one shop, so the correction replaces the MRP that shop typed.
    if (p.isCustom && 'mrp' in body) await db.q('update app.store_products set mrp = null where product_id = $1', [id]);
    await saveProductDetails(db, await familyOf(db, id), shared);
    await audit(db, admin.id, 'product_update', 'product', id, { fields: Object.keys(body) });
    return ok(await productDetail(db, id));
  }
  if (method !== 'POST' || !m[2]) return null;
  const reason = text(body.reason);
  const needsReason = m[2] === 'remove' || body.blocked;
  if (needsReason && !goodReason(reason)) return invalidField('reason', REASON);
  const family = json(await familyOf(db, id)); // hiding or removing a product covers all its sizes
  const IN_FAMILY = 'in (select jsonb_array_elements_text($1::text::jsonb))';
  if (m[2] === 'remove') {
    // Kept in the database (past orders refer to it) but gone from every store, cart and list.
    await db.q('update app.products set deleted_at = now(), blocked_at = coalesce(blocked_at, now()), blocked_reason = $2, blocked_by = $3 where id ' + IN_FAMILY, [family, reason, admin.id]);
    await db.q('delete from app.cart_items where store_product_id in (select id from app.store_products where product_id ' + IN_FAMILY + ')', [family]);
    await db.q('delete from app.carts c where not exists (select 1 from app.cart_items i where i.user_id = c.user_id and i.store_id = c.store_id)');
    await audit(db, admin.id, 'product_remove', 'product', id, { reason, name: p.name });
    return ok({ productId: id, removed: true });
  }
  const blocked = Boolean(body.blocked);
  await db.q('update app.products set blocked_at = $2, blocked_reason = $3, blocked_by = $4 where id ' + IN_FAMILY, blocked ? [family, new Date().toISOString(), reason, admin.id] : [family, null, null, null]);
  await audit(db, admin.id, blocked ? 'product_block' : 'product_unblock', 'product', id, { reason: reason || null });
  return ok(await productDetail(db, id));
}

// ---------------------------------------------------------------- categories
const listCategories = async (db) =>
  (
    await db.q('select c.*, (select count(distinct coalesce(p.variant_group_id, p.id))::int from app.products p where p.category_id = c.id and p.deleted_at is null) as products from app.categories c order by c.sort_order, c.id')
  ).map((c) => ({ id: c.id, name: c.name, slug: c.slug, imageUrl: c.image_url, isActive: c.is_active, isNew: c.is_new, sortOrder: c.sort_order, productCount: c.products }));

async function handleCategories(c, admin) {
  const { db, method, path, body } = c;
  if (method === 'GET' && path === '/admin/categories') return ok(await listCategories(db));
  const name = text(body.name);
  const nameProblem = async (exceptId) => {
    if (name.length < 2 || name.length > 40) return invalidField('name', 'Name must be 2–40 characters.');
    const msg = 'A category with this name already exists.';
    return (await db.one('select 1 as x from app.categories where lower(name) = lower($1) and id is distinct from $2', [name, exceptId])) ? fail(409, 'DUPLICATE', msg, { fieldErrors: { name: msg } }) : null;
  };
  if (body.imageUrl != null && !validImageUrl(body.imageUrl)) return invalidField('image', 'Upload the photo first.');

  if (method === 'POST' && path === '/admin/categories') {
    const problem = await nameProblem(null);
    if (problem) return problem;
    const id = newId('cat');
    await db.q('insert into app.categories (id, slug, name, image_url, is_new, sort_order) select $1, $2, $3, $4, true, coalesce(max(sort_order), 0) + 1 from app.categories', [id, name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, body.imageUrl ?? null]);
    await audit(db, admin.id, 'category_create', 'category', id, { name });
    return ok((await listCategories(db)).find((x) => x.id === id), 201);
  }
  const m = /^\/admin\/categories\/([^/]+)(\/move)?$/.exec(path);
  if (!m) return null;
  const id = decodeURIComponent(m[1]);
  const cat = await db.one('select * from app.categories where id = $1', [id]);
  if (!cat) return notFound('Category not found.');
  if (method === 'POST' && m[2]) await move(db, 'app.categories', id, body.direction);
  else if (method === 'PATCH' && !m[2]) {
    const problem = 'name' in body ? await nameProblem(id) : null;
    if (problem) return problem;
    const flag = (k, current) => (k in body ? Boolean(body[k]) : current);
    await db.q('update app.categories set name = $2, is_active = $3, is_new = $4, image_url = $5 where id = $1', [id, 'name' in body ? name : cat.name, flag('isActive', cat.is_active), flag('isNew', cat.is_new), 'imageUrl' in body ? body.imageUrl : cat.image_url]);
    await audit(db, admin.id, 'category_update', 'category', id, { fields: Object.keys(body) });
  } else return null;
  return ok(await listCategories(db));
}

// ---------------------------------------------------------------- stores
const STORE_STATS = `
  left join app.users u on u.id = s.owner_id
  left join lateral (select count(*)::int as orders, coalesce(sum(o.total) filter (where o.status in (${COMPLETED})), 0)::float8 as gmv from app.orders o where o.store_id = s.id and not o.unpaid) o on true
  left join lateral (select count(distinct l.family_id)::int as products from app.listings l where l.store_id = s.id and not l.is_removed) l on true`;
const storeRow = (s) => ({
  id: String(s.id),
  name: s.name,
  category: s.category,
  address: s.address,
  isActive: s.is_active,
  isLive: s.is_live,
  isOpen: s.is_live && s.availability === 'open',
  availability: s.availability,
  serviceRadiusMetres: s.service_radius_metres,
  effectiveRadiusMetres: s.radius_metres,
  owner: s.owner_id ? { id: s.owner_id, name: s.owner_name, phoneMasked: maskPhone(s.owner_phone), suspended: s.owner_status === 'suspended' } : null,
  orders: s.orders,
  gmv: s.gmv,
  products: s.products,
});
const STORE_FIELDS = 's.*, u.full_name as owner_name, u.phone as owner_phone, o.orders, o.gmv, l.products';

async function handleStores(c, admin) {
  const { db, method, path, body, query } = c;
  if (method === 'GET' && path === '/admin/stores') {
    const p = params();
    const page = paging(query, { size: 25, max: 100 });
    const where = ['true'];
    if (query.status === 'active') where.push('s.is_live');
    if (query.status === 'inactive') where.push('not s.is_live');
    if (text(query.q)) {
      const term = p.add(like(text(query.q).slice(0, 60)));
      where.push(`(s.name ilike ${term} or s.address ilike ${term} or exists (select 1 from app.users x where x.id = s.owner_id and x.full_name ilike ${term}))`);
    }
    const rows = await db.q(
      `select ${STORE_FIELDS}, s.total_rows from (select s.*, count(*) over () as total_rows from app.store_status s where ${where.join(' and ')} order by lower(s.name), s.id limit ${page.pageSize} offset ${page.offset}) s ${STORE_STATS} order by lower(s.name), s.id`,
      p.values
    );
    return ok(paged(rows, page, storeRow));
  }
  const m = /^\/admin\/stores\/([^/]+)(\/status)?$/.exec(path);
  if (!m) return null;
  const load = () => db.one(`select ${STORE_FIELDS} from app.store_status s ${STORE_STATS} where s.id = $1`, [storeKey(decodeURIComponent(m[1]))]);
  const s = await load();
  if (!s) return notFound('Store not found.');
  if (method === 'GET' && !m[2]) {
    return ok({ ...storeRow(s), latitude: s.latitude, longitude: s.longitude, phone: s.phone, hoursLabel: hoursLabel(s.hours), deactivateReason: s.deactivate_reason, recentOrders: (await listOrders(db, 'o.store_id = $1', [s.id], {}, 10)).items });
  }
  if (method !== 'POST' || !m[2]) return null;
  const active = Boolean(body.active);
  const reason = text(body.reason);
  if (!active && !goodReason(reason)) return invalidField('reason', REASON);
  await db.q('update app.stores set is_active = $2, deactivate_reason = $3 where id = $1', [s.id, active, active ? null : reason]);
  await audit(db, admin.id, active ? 'store_activate' : 'store_deactivate', 'store', String(s.id), { reason: reason || null });
  return ok(storeRow(await load()));
}

// ---------------------------------------------------------------- one order
// There is no live-orders list here: an order is opened from a customer, shop or partner, to look into
// it or to cancel one a suspended shop left behind.
async function handleOrder(c, admin) {
  const { db, method, path, body } = c;
  const m = /^\/admin\/orders\/([^/]+)(\/cancel)?$/.exec(path);
  if (!m) return null;
  const o = await loadOrder(db, 'o.id = $1', [decodeURIComponent(m[1])], { lock: method === 'POST' });
  if (!o) return notFound('Order not found.');
  const present = async (x) => {
    const u = await db.one('select id, full_name, phone from app.users where id = $1', [x.user_id]);
    return { ...orderView(x), customer: { id: u.id, name: u.full_name, phoneMasked: maskPhone(u.phone) }, canAdminCancel: CANCELLABLE.includes(x.status), refund: await refundView(c, x.id) };
  };
  if (method === 'GET' && !m[2]) return ok(await present(o));
  if (method !== 'POST' || !m[2]) return null;
  if (!CANCELLABLE.includes(o.status)) return fail(409, 'CANNOT_CANCEL', 'Orders already picked up, delivered or closed can’t be cancelled.');
  const reason = text(body.reason);
  if (!goodReason(reason)) return invalidField('reason', REASON);
  const closed = await closeOrder(db, o, 'cancelled', { reason, by: 'admin' });
  await notify(db, o.user_id, 'order_cancelled_admin', { title: 'Order cancelled', body: reason, params: { number: o.order_number, reason }, data: { orderId: o.id } });
  await audit(db, admin.id, 'order_cancel', 'order', o.id, { reason });
  return ok(await present(closed));
}

// ---------------------------------------------------------------- settings and reports
async function handleSettings(c, admin) {
  const { db, method, body } = c;
  const view = async () => {
    const { commissionRate, partnerPay, codEnabled, maxServiceRadiusMetres, support } = await settings(db);
    return { commissionRate, partnerPay, codEnabled, maxServiceRadiusMetres, supportPhone: support.phone, supportEmail: support.email, supportHours: support.hours, serviceRangeOptions: SERVICE_RANGE_OPTIONS };
  };
  if (method === 'GET') return ok(await view());
  if (method !== 'PATCH') return null;
  const e = {};
  if ('commissionRate' in body && !(Number.isFinite(body.commissionRate) && body.commissionRate >= 0 && body.commissionRate <= 0.3)) e.commissionRate = 'Commission must be 0–30%.';
  if ('partnerPay' in body && !(Number.isInteger(body.partnerPay) && body.partnerPay >= 0 && body.partnerPay <= 200)) e.partnerPay = 'Payout must be ₹0–₹200.';
  if ('maxServiceRadiusMetres' in body && !SERVICE_RANGE_OPTIONS.includes(body.maxServiceRadiusMetres)) e.maxServiceRadiusMetres = 'Choose one of the service ranges.';
  // Support contacts shown to customers; an empty value hides that line.
  if (body.supportPhone && !/^\+?[\d ]{8,16}$/.test(body.supportPhone)) e.supportPhone = 'Enter a valid phone number.';
  if (body.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.supportEmail)) e.supportEmail = 'Enter a valid email address.';
  if (text(body.supportHours).length > 80) e.supportHours = 'Keep it under 80 characters.';
  if (Object.keys(e).length) return invalid(e);
  const next = { ...(await view()), ...body };
  await db.q('update app.platform_settings set commission_rate = $1, partner_pay = $2, cod_enabled = $3, max_service_radius_metres = $4, support_phone = $5, support_email = $6, support_hours = $7, updated_at = now()', [next.commissionRate, next.partnerPay, Boolean(next.codEnabled), next.maxServiceRadiusMetres, ...[next.supportPhone, next.supportEmail, next.supportHours].map((v) => text(v) || null)]);
  await audit(db, admin.id, 'settings_update', 'settings', 'platform', body);
  return ok(await view());
}

async function reports(db, query) {
  const range = dateRange(query);
  if (!range) return fail(400, 'VALIDATION_ERROR', 'Choose a valid date range.');
  const { commissionRate } = await settings(db);
  const values = [range.start, range.end, commissionRate];
  const from = 'from app.orders where not unpaid and placed_at >= $1 and placed_at < $2';
  const t = await db.one(
    `select count(*)::int as orders, count(*) filter (where status in (${COMPLETED}))::int as completed, count(*) filter (where status in (${CANCELLED}))::int as cancelled,
       coalesce(sum(total) filter (where status in (${COMPLETED})), 0)::float8 as gmv, coalesce(sum(round(total * $3::numeric)) filter (where status in (${COMPLETED})), 0)::float8 as commission,
       coalesce(sum(partner_earning) filter (where status in (${COMPLETED})), 0)::float8 as payouts ${from}`,
    values
  );
  const byStore = await db.q(
    `select store_id::text as "storeId", max(store_name) as name, count(*)::int as orders, sum(total)::float8 as gmv, sum(round(total * $3::numeric))::float8 as commission ${from} and status in (${COMPLETED}) group by store_id order by gmv desc limit 100`,
    values
  );
  const byDay = await db.q(
    `select to_char(placed_at at time zone '${TZ}', 'YYYY-MM-DD') as date, count(*)::int as orders, coalesce(sum(total) filter (where status in (${COMPLETED})), 0)::float8 as gmv ${from} group by 1 order by 1`,
    values.slice(0, 2)
  );
  return ok({ from: range.from, to: range.to, orders: t.orders, completed: t.completed, cancelled: t.cancelled, gmv: t.gmv, commission: t.commission, partnerPayouts: t.payouts, commissionRate, byStore, byDay });
}

// ---------------------------------------------------------------- routes
export async function handleAdmin(c) {
  const { db, method, path, query } = c;
  if (!path.startsWith('/admin')) return null;
  const admin = await requireRole(c, 'admin', 'Admins only.');

  if (method === 'GET' && path === '/admin/dashboard') return dashboard(db);
  if (method === 'GET' && path === '/admin/reports') return reports(db, query);
  if (path === '/admin/settings') return handleSettings(c, admin);
  if (method === 'POST' && path === '/admin/uploads/image') return uploadImage(c, 'products/catalogue');
  for (const handle of [handleAdminApplications, handleAdminRange, handleAccounts, handleStores, handleProducts, handleCategories, handleOrder, handleAdminSupport]) {
    const response = await handle(c, admin);
    if (response) return response;
  }
  return null;
}

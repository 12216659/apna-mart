// /shopkeeper – a shopkeeper's own store: dashboard, settings, products, stock, orders, earnings.
// Only an approved shopkeeper, only their own store; order actions follow a fixed state machine.
import { ACTIVE_STATUSES, CANCELLED_STATUSES, COMPLETED_STATUSES, PHONE_RE, TZ, dateRange, fail, invalid, invalidField, iso, istDate, istTime, json, like, maskPhone, newId, notFound, ok, paged, paging, params, settings, sqlList, text, uploadImage, validImageUrl } from './lib.js';
import { DAYS, LISTING, deliveryOption, hoursLabel, loadStore, pickupOption, stockStatus, storeProduct } from './catalog.js';
import { notify } from './notifications.js';
import { advance, closeOrder, loadOrder, orderView } from './orders.js';
import { attemptsLeft, isExpired, issueOtp, otpRecord, verifyOtp } from './otp.js';
import { handleShopRange, storeRangeFields } from './range.js';
import { requireRole } from './session.js';

const STOCK_REASONS = ['restock', 'damaged', 'correction', 'returned', 'sold_offline'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const AVAILABILITY = ['open', 'closed', 'temporarily_unavailable'];
const CANCELLED = sqlList(CANCELLED_STATUSES);
const COMPLETED = sqlList(COMPLETED_STATUSES);
const GROUPS = { new: ['placed'], active: ACTIVE_STATUSES.filter((s) => s !== 'placed'), completed: COMPLETED_STATUSES, cancelled: CANCELLED_STATUSES };

// ---------------------------------------------------------------- orders
/** What the shop may do next. After "ready" a delivery belongs to the partner. */
function allowedActions(o) {
  if (o.status === 'placed') return ['accept', 'reject'];
  if (o.status === 'confirmed') return ['start_preparing', 'reject'];
  if (o.status === 'preparing') return ['mark_ready'];
  // "Collected" only unlocks after the customer's pickup OTP was verified.
  if (o.status === 'ready_for_pickup' && o.pickup_verified_at) return ['mark_collected'];
  return [];
}

const orderSummary = (o) => ({
  id: o.id,
  orderNumber: o.order_number,
  customerName: o.customer_name,
  placedAt: iso(o.placed_at),
  itemCount: o.item_count,
  total: Number(o.total),
  status: o.status,
  fulfilment: o.fulfilment,
  paymentStatusLabel: o.payment.label,
  pickupVerified: Boolean(o.pickup_verified_at),
  pickupSlot: o.pickup_slot,
  arrivedAt: iso(o.arrived_at),
});

/** The pickup OTP's state only – never the code, hash or salt. */
async function pickupOtpState(db, o) {
  if (o.fulfilment !== 'pickup') return null;
  const rec = await otpRecord(db, o.id, 'pickup');
  const by = o.pickup_verified_by ? await db.one('select full_name from app.users where id = $1', [o.pickup_verified_by]) : null;
  return {
    required: true,
    verified: Boolean(o.pickup_verified_at),
    verifiedAt: iso(o.pickup_verified_at),
    verifiedByName: by?.full_name || null,
    attemptsLeft: attemptsLeft(rec),
    expired: !o.pickup_verified_at && isExpired(rec),
    locked: attemptsLeft(rec) === 0,
  };
}
async function shopOrder(db, o) {
  const customer = await db.one('select full_name, phone from app.users where id = $1', [o.user_id]);
  return { ...orderView(o), customer: { name: customer.full_name, phoneMasked: maskPhone(customer.phone) }, pickupOtp: await pickupOtpState(db, o), allowedActions: allowedActions(o) };
}

const PICKUP_ERRORS = {
  OTP_INVALID: [400, 'Incorrect pickup OTP. Please try again.'],
  OTP_ATTEMPTS_EXCEEDED: [429, 'Too many incorrect pickup OTPs. Ask the customer to get a new OTP in their app.'],
  OTP_EXPIRED: [410, 'This pickup OTP has expired. Ask the customer to get a new OTP in their app.'],
  OTP_ALREADY_USED: [409, 'This pickup OTP has already been used.'],
  OTP_NOT_AVAILABLE: [409, 'There is no pickup OTP for this order. Ask the customer to open the order in their app.'],
};

async function verifyPickup(c, user, o) {
  const { db, body } = c;
  if (o.fulfilment !== 'pickup') return fail(409, 'NOT_PICKUP_ORDER', 'This is a delivery order. The delivery partner verifies the customer’s delivery OTP.');
  if (o.pickup_verified_at) return fail(409, 'OTP_ALREADY_USED', 'Pickup is already verified for this order.');
  if (o.status !== 'ready_for_pickup') return fail(409, 'NOT_READY', 'Mark the order ready for pickup before verifying the customer’s OTP.', { details: { status: o.status } });
  const result = await verifyOtp(db, o.id, 'pickup', body.otp, user.id);
  if (!result.ok) {
    const [status, message] = PICKUP_ERRORS[result.code];
    return fail(status, result.code, message, { details: { attemptsLeft: result.attemptsLeft ?? null } });
  }
  await db.q('update app.orders set pickup_verified_at = now(), pickup_verified_by = $2 where id = $1', [o.id, user.id]);
  await notify(db, o.user_id, 'order_pickup_verified', { title: `Order ${o.order_number}`, body: `${o.store_name} verified your pickup OTP.`, params: { number: o.order_number, store: o.store_name }, data: { orderId: o.id } });
  return ok(await shopOrder(db, await loadOrder(db, 'o.id = $1', [o.id])));
}

async function orderAction(c, o) {
  const { db, body } = c;
  const action = body.action;
  const allowed = allowedActions(o);
  if (!allowed.includes(action)) return fail(409, 'INVALID_TRANSITION', 'This order has changed. Refresh to see what you can do now.', { details: { status: o.status, allowedActions: allowed } });
  const reason = text(body.reason);
  if (action === 'reject' && (reason.length < 3 || reason.length > 200)) return invalidField('reason', 'Tell the customer why (3–200 characters).');

  const next = { accept: 'confirmed', reject: 'rejected', start_preparing: 'preparing', mark_ready: o.fulfilment === 'pickup' ? 'ready_for_pickup' : 'ready', mark_collected: 'collected' }[action];
  const collected = { completed_at: new Date().toISOString(), payment: { ...o.payment, status: 'paid' } };
  const changed = action === 'reject' ? await closeOrder(db, o, 'rejected', { reason }) : await advance(db, o, next, next === 'collected' ? collected : {});
  if (next === 'ready_for_pickup' && !(await otpRecord(db, o.id, 'pickup'))) await issueOtp(c, o, 'pickup');

  const type = { confirmed: 'order_accepted', rejected: 'order_rejected', ready_for_pickup: 'order_ready_pickup', collected: 'order_collected' }[next];
  if (type) {
    await notify(db, o.user_id, type, { title: `Order ${o.order_number}`, body: `${o.store_name}: ${next.replace(/_/g, ' ')}`, params: { number: o.order_number, store: o.store_name, reason }, data: { orderId: o.id } });
  }
  if (next === 'ready') {
    // Tell online partners within reach that a delivery is waiting.
    const partners = await db.q("select p.user_id from app.partners p join app.users u on u.id = p.user_id where p.online and u.status = 'active' and p.latitude is not null and app.distance_m(p.latitude, p.longitude, $1::float8, $2::float8) <= 3000 limit 50", [
      o.store_latitude,
      o.store_longitude,
    ]);
    for (const p of partners) await notify(db, p.user_id, 'delivery_request', { title: 'New delivery request', body: `Pick up from ${o.store_name}.`, params: { store: o.store_name }, data: { route: 'DeliveryDashboard' } });
  }
  return ok(await shopOrder(db, changed));
}

// ---------------------------------------------------------------- store
const storeHours = (hours) =>
  DAYS.map((day) => {
    const h = (hours || []).find((x) => x.day === day) || { open: '09:00', close: '21:00', closed: true };
    return { day, open: h.open, close: h.close, closed: Boolean(h.closed) };
  });

const shopStore = async (db, s) => ({
  id: s.id,
  name: s.name,
  category: s.category,
  address: s.address,
  latitude: s.latitude,
  longitude: s.longitude,
  phone: s.phone,
  isOpen: s.availability === 'open',
  availability: s.availability,
  isActive: s.is_active, // false = taken off the marketplace by Apna Mart
  hours: storeHours(s.hours),
  hoursLabel: hoursLabel(s.hours),
  minOrderAmount: s.min_order_amount,
  delivery: deliveryOption(s),
  pickup: pickupOption(s),
  ...(await storeRangeFields(db, s)),
});

const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

async function updateStore(c, s) {
  const { db, body } = c;
  const e = {};
  if ('name' in body && (text(body.name).length < 2 || text(body.name).length > 60)) e.name = 'Store name must be 2–60 characters.';
  if (body.phone && !PHONE_RE.test(body.phone)) e.phone = 'Enter a valid mobile number.';
  if ('serviceRadiusMetres' in body) e.serviceRadiusMetres = 'Service range changes need Apna Mart approval. Send a range change request.';
  if ('availability' in body && !AVAILABILITY.includes(body.availability)) e.availability = 'Choose open, closed or temporarily unavailable.';
  if ('minOrderAmount' in body && !whole(body.minOrderAmount, 0, 5000)) e.minOrderAmount = 'Minimum order must be ₹0–₹5000.';
  if ('hours' in body) {
    const days = Array.isArray(body.hours) && body.hours.length === 7 && DAYS.every((d, i) => body.hours[i]?.day === d);
    if (!days || body.hours.some((h) => !h.closed && (!TIME_RE.test(h.open) || !TIME_RE.test(h.close) || h.open >= h.close))) e.hours = 'Each open day needs an opening time before its closing time (HH:MM).';
  }
  const delivery = { ...deliveryOption(s), ...(body.delivery || {}) };
  const pickup = { ...pickupOption(s), ...(body.pickup || {}) };
  if (body.delivery && !whole(delivery.fee, 0, 200)) e.deliveryFee = 'Delivery fee must be ₹0–₹200.';
  if (text(delivery.description).length > 120) e.deliveryDescription = 'Keep it under 120 characters.';
  if (text(pickup.instructions).length > 200) e.pickupInstructions = 'Keep it under 200 characters.';
  if (!delivery.available && !pickup.available) e.pickup = 'Offer at least one of home delivery or store pickup.';
  if (Object.keys(e).length) return invalid(e);

  await db.q(
    `update app.stores set name = $2, phone = $3, availability = $4, min_order_amount = $5, hours = $6::text::jsonb,
       delivery_available = $7, delivery_fee = $8, delivery_description = $9, pickup_available = $10, pickup_instructions = $11 where id = $1`,
    [
      s.id,
      'name' in body ? text(body.name) : s.name,
      'phone' in body ? body.phone || null : s.phone,
      body.availability ?? ('isOpen' in body ? (body.isOpen ? 'open' : 'closed') : s.availability), // isOpen: older clients
      body.minOrderAmount ?? s.min_order_amount,
      json('hours' in body ? storeHours(body.hours) : s.hours),
      Boolean(delivery.available),
      delivery.fee,
      text(delivery.description),
      Boolean(pickup.available),
      text(pickup.instructions),
    ]
  );
  return ok(await shopStore(db, await loadStore(db, s.id)));
}

// ---------------------------------------------------------------- products
const isLow = (l) => l.is_active && l.stock <= l.low_stock_threshold;
const shopProduct = (l) => ({
  ...storeProduct(l),
  subcategory: l.subcategory,
  isActive: l.is_active && !l.is_blocked,
  isBlocked: l.is_blocked, // hidden by Apna Mart: the shop can't turn it back on
  lowStockThreshold: l.low_stock_threshold,
  isLowStock: isLow(l),
  isCustom: l.is_custom,
  stockStatus: stockStatus(l.stock),
});
const FROM_LISTINGS = 'from app.listings l join app.stores s on s.id = l.store_id';
const loadMine = (db, storeId, id) => db.one(`select ${LISTING} ${FROM_LISTINGS} where l.id = $1 and l.store_id = $2 and not l.is_removed`, [id, storeId]);

async function listProducts(db, storeId, query) {
  const p = params(storeId);
  const page = paging(query);
  const where = ['l.store_id = $1', 'not l.is_removed'];
  if (query.status === 'active') where.push('l.is_active');
  if (query.status === 'inactive') where.push('not l.is_active');
  if (query.lowStock === 'true') where.push('l.is_active and l.stock <= l.low_stock_threshold');
  if (query.stock === 'in') where.push('l.stock > 0');
  if (query.stock === 'low') where.push('l.stock > 0 and l.stock <= l.low_stock_threshold');
  if (query.stock === 'out') where.push('l.stock = 0');
  if (query.categoryId) where.push(`l.category_id = ${p.add(query.categoryId)}`);
  if (text(query.q)) where.push(`(l.name || ' ' || coalesce(l.brand, '')) ilike ${p.add(like(text(query.q).slice(0, 60)))}`);
  const rows = await db.q(
    `select ${LISTING}, count(*) over () as total ${FROM_LISTINGS} where ${where.join(' and ')} order by (l.is_active and not l.is_blocked) desc, lower(l.name), l.id limit ${page.pageSize} offset ${page.offset}`,
    p.values
  );
  return ok(paged(rows, page, shopProduct));
}

/** Checks shared by the shop's and the admin's product forms: name, pack size, category, texts and photo. */
export async function productDetailProblems(db, body, { creating }) {
  const e = {};
  const has = (k) => creating || k in body;
  if (has('name') && (text(body.name).length < 2 || text(body.name).length > 80)) e.name = 'Name must be 2–80 characters.';
  if (has('unitLabel') && (!text(body.unitLabel) || text(body.unitLabel).length > 30)) e.unitLabel = 'Enter the pack size, e.g. 1 kg.';
  if (has('categoryId') && !(await db.one('select 1 as x from app.categories where id = $1', [text(body.categoryId)]))) e.categoryId = 'Choose a category.';
  if (text(body.brand).length > 60) e.brand = 'Keep it under 60 characters.';
  if (text(body.description).length > 500) e.description = 'Keep it under 500 characters.';
  if (text(body.subcategory).length > 40) e.subcategory = 'Keep it under 40 characters.';
  if (body.imageUrl != null && !validImageUrl(body.imageUrl)) e.imageUrl = 'Upload the photo first.';
  return e;
}
const DETAIL_COLUMNS = { name: 'name', brand: 'brand', unitLabel: 'unit_label', categoryId: 'category_id', description: 'description', subcategory: 'subcategory', imageUrl: 'image_url', mrp: 'mrp' };
const NOT_NULL = ['name', 'unitLabel', 'categoryId', 'description', 'mrp'];
/** Saves the detail fields present in `body` on the product itself. */
export async function saveProductDetails(db, productId, body, keys = Object.keys(DETAIL_COLUMNS)) {
  const present = keys.filter((k) => k in body && !(k === 'mrp' && body.mrp == null));
  if (!present.length) return;
  const value = (k) => (k === 'mrp' ? body.mrp : NOT_NULL.includes(k) ? text(body[k]) : text(body[k]) || null);
  await db.q(`update app.products set ${present.map((k, i) => `${DETAIL_COLUMNS[k]} = $${i + 2}`).join(', ')} where id = $1`, [productId, ...present.map(value)]);
}

const MAX_PRICE = 100000;
const validPrice = (v) => Number.isFinite(v) && v > 0 && v <= MAX_PRICE;
const CATALOGUE_ONLY = 'Details of catalogue products are managed by Apna Mart.';
const DETAILS = ['name', 'brand', 'unitLabel', 'categoryId', 'description', 'subcategory', 'imageUrl'];

async function productProblems(db, body, current = null) {
  const creating = !current;
  let e = {};
  if (creating || current.is_custom) e = await productDetailProblems(db, body, { creating });
  else if (DETAILS.some((k) => k in body)) e.name = CATALOGUE_ONLY;
  if ((creating || 'price' in body) && !validPrice(body.price)) e.price = 'Enter a price between ₹1 and ₹1,00,000.';
  if (body.mrp != null && !validPrice(body.mrp)) e.mrp = 'Enter a valid MRP.';
  if (creating && !whole(body.stock, 0, 10000)) e.stock = 'Opening stock must be 0–10,000.';
  if ('lowStockThreshold' in body && !whole(body.lowStockThreshold, 0, 1000)) e.lowStockThreshold = 'Enter 0–1000.';
  const price = 'price' in body ? body.price : current?.price;
  const mrp = 'mrp' in body ? body.mrp : current?.mrp;
  if (!e.mrp && mrp != null && Number(mrp) < Number(price)) e.mrp = 'MRP can’t be lower than the price.';
  return Object.keys(e).length ? e : null;
}

const recordStock = (db, id, change, reason, balance, note = null) => db.q('insert into app.stock_history (store_product_id, change, reason, balance, note) values ($1, $2, $3, $4, $5)', [id, change, reason, balance, note]);

async function createProduct(c, store) {
  const { db, body } = c;
  const problems = await productProblems(db, body);
  if (problems) return invalid(problems);
  const productId = newId('pc');
  const id = `sp_${store.id}_${productId}`;
  await db.q('insert into app.products (id, category_id, name, unit_label, mrp, owner_store_id) values ($1, $2, $3, $4, $5, $6)', [productId, body.categoryId, text(body.name), text(body.unitLabel), body.mrp ?? body.price, store.id]);
  await saveProductDetails(db, productId, body, ['brand', 'description', 'subcategory', 'imageUrl']);
  await db.q('insert into app.store_products (id, store_id, product_id, price, stock, low_stock_threshold, is_active) values ($1, $2, $3, $4, $5, $6, $7)', [id, store.id, productId, body.price, body.stock, body.lowStockThreshold ?? 5, body.isActive !== false]);
  await recordStock(db, id, body.stock, 'initial', body.stock);
  return ok(shopProduct(await loadMine(db, store.id, id)), 201);
}

async function updateProduct(c, store, l) {
  const { db, body } = c;
  const problems = await productProblems(db, body, l);
  if (problems) return invalid(problems);
  if (body.isActive === true && l.is_blocked) return fail(409, 'PRODUCT_BLOCKED', 'Apna Mart has hidden this product. Contact support to restore it.');
  if (l.is_custom) await saveProductDetails(db, l.product_id, body, DETAILS);
  await db.q(`update app.store_products set price = $2, is_active = $3, low_stock_threshold = $4 ${'mrp' in body ? ', mrp = $5' : ''} where id = $1`, [
    l.id,
    body.price ?? l.price,
    'isActive' in body ? Boolean(body.isActive) : l.is_active,
    body.lowStockThreshold ?? l.low_stock_threshold,
    ...('mrp' in body ? [body.mrp] : []),
  ]);
  return ok(shopProduct(await loadMine(db, store.id, l.id)));
}

async function changeStock(c, store, l) {
  const { db, body } = c;
  const change = Number(body.change);
  const e = {};
  if (!Number.isInteger(change) || change === 0 || Math.abs(change) > 10000) e.change = 'Enter a whole number other than 0.';
  if (!STOCK_REASONS.includes(body.reason)) e.reason = 'Choose a reason.';
  if (text(body.note).length > 120) e.note = 'Keep the note under 120 characters.';
  if (Object.keys(e).length) return invalid(e);
  // One conditional update: an order placed at the same moment can't push the stock below zero.
  const row = await db.one('update app.store_products set stock = stock + $2 where id = $1 and stock + $2 >= 0 returning stock', [l.id, change]);
  if (!row) return fail(409, 'STOCK_NEGATIVE', `Stock can't go below 0. Only ${l.stock} in stock.`, { details: { available: l.stock } });
  await recordStock(db, l.id, change, body.reason, row.stock, text(body.note) || null);
  return ok(shopProduct(await loadMine(db, store.id, l.id)));
}

// ---------------------------------------------------------------- dashboard and earnings
async function dashboard(db, store) {
  const start = istTime(istDate(), '00:00').toISOString();
  const products = await db.one(
    `select count(*)::int as products, count(*) filter (where is_active and not is_blocked)::int as active, count(*) filter (where is_active and stock = 0)::int as out,
       count(*) filter (where is_active and stock <= low_stock_threshold)::int as low from app.listings where store_id = $1 and not is_removed`,
    [store.id]
  );
  const o = await db.one(
    `select count(*)::int as orders, count(*) filter (where status in (${COMPLETED}))::int as completed, coalesce(sum(total) filter (where status in (${COMPLETED})), 0)::float8 as sales,
       count(*) filter (where placed_at >= $2 and status not in (${CANCELLED}))::int as today_orders, coalesce(sum(total) filter (where placed_at >= $2 and status not in (${CANCELLED})), 0)::float8 as today_revenue,
       count(*) filter (where placed_at >= $2 and status in (${COMPLETED}))::int as today_completed,
       count(*) filter (where status = 'placed')::int as fresh, count(*) filter (where status in (${sqlList(GROUPS.active)}))::int as active
     from app.orders where store_id = $1 and not unpaid`,
    [store.id, start]
  );
  const recent = await db.q("select o.*, u.full_name as customer_name from app.orders o join app.users u on u.id = o.user_id where o.store_id = $1 and o.status = 'placed' order by o.placed_at desc, o.id desc limit 5", [store.id]);
  const low = await db.q(`select ${LISTING} ${FROM_LISTINGS} where l.store_id = $1 and not l.is_removed and l.is_active and l.stock <= l.low_stock_threshold order by l.stock, lower(l.name) limit 8`, [store.id]);
  return ok({
    store: { id: store.id, name: store.name, isOpen: store.availability === 'open', availability: store.availability, isActive: store.is_active, category: store.category, hoursLabel: hoursLabel(store.hours) },
    totals: { products: products.products, activeProducts: products.active, outOfStock: products.out, orders: o.orders, completedOrders: o.completed, sales: o.sales },
    today: { orders: o.today_orders, revenue: o.today_revenue, completed: o.today_completed },
    newOrders: o.fresh,
    activeOrders: o.active,
    recentNew: recent.map(orderSummary),
    lowStockCount: products.low,
    lowStock: low.map(shopProduct),
  });
}

async function earnings(db, store, query) {
  const range = dateRange(query);
  if (!range) return fail(400, 'VALIDATION_ERROR', 'Choose a valid date range.');
  const { commissionRate } = await settings(db);
  const rows = await db.q(
    `select to_char(completed_at at time zone '${TZ}', 'YYYY-MM-DD') as date, count(*)::int as orders, sum(total)::float8 as gross, sum(round(total * $4::numeric))::float8 as commission
     from app.orders where store_id = $1 and status in (${COMPLETED}) and completed_at >= $2 and completed_at < $3 group by 1 order by 1 desc`,
    [store.id, range.start, range.end, commissionRate]
  );
  const days = rows.map((d) => ({ date: d.date, orders: d.orders, gross: d.gross, commission: d.commission, net: d.gross - d.commission }));
  const sum = (k) => days.reduce((n, d) => n + d[k], 0);
  return ok({ from: range.from, to: range.to, commissionRate, orders: sum('orders'), gross: sum('gross'), commission: sum('commission'), net: sum('net'), days });
}

// ---------------------------------------------------------------- routes
export async function handleShop(c) {
  const { db, method, path, query } = c;
  if (!path.startsWith('/shopkeeper')) return null;
  if (method === 'POST' && path === '/shopkeeper/register') return fail(410, 'GONE', 'Apply with POST /shopkeeper/applications.');

  const user = await requireRole(c, 'shopkeeper', 'Only shopkeepers can do this.');
  if (user.status !== 'active') return fail(403, 'NOT_APPROVED', 'Your store is waiting for approval.');
  if (user.must_change_password) return fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Set your own password before managing your store.');
  if (!user.store_id) return fail(409, 'STORE_NOT_READY', 'Your store is approved but not set up yet. Please contact support.');
  const store = await loadStore(db, user.store_id);

  if (method === 'GET' && path === '/shopkeeper/dashboard') return dashboard(db, store);
  if (method === 'GET' && path === '/shopkeeper/earnings') return earnings(db, store, query);
  if (method === 'GET' && path === '/shopkeeper/store') return ok(await shopStore(db, store));
  if (method === 'PATCH' && path === '/shopkeeper/store') return updateStore(c, store);
  if (path === '/shopkeeper/store/service-range') return handleShopRange(c, user, store);
  if (method === 'POST' && path === '/shopkeeper/uploads/product-image') return uploadImage(c, `products/${store.id}`);
  if (method === 'GET' && path === '/shopkeeper/products') return listProducts(db, store.id, query);
  if (method === 'POST' && path === '/shopkeeper/products') return createProduct(c, store);

  let m = /^\/shopkeeper\/products\/([^/]+)(\/stock|\/stock-history)?$/.exec(path);
  if (m) {
    const l = await loadMine(db, store.id, decodeURIComponent(m[1]));
    if (!l) return notFound('Product not found in your store.');
    if (method === 'GET' && !m[2]) return ok(shopProduct(l));
    if (method === 'PATCH' && !m[2]) return updateProduct(c, store, l);
    if (method === 'POST' && m[2] === '/stock') return changeStock(c, store, l);
    if (method === 'GET' && m[2] === '/stock-history') {
      const page = paging(query);
      const rows = await db.q(`select *, count(*) over () as total from app.stock_history where store_product_id = $1 order by id desc limit ${page.pageSize} offset ${page.offset}`, [l.id]);
      return ok(paged(rows, page, (h) => ({ id: String(h.id), at: iso(h.created_at), change: h.change, reason: h.reason, note: h.note, orderNumber: h.order_number, balance: h.balance })));
    }
    if (method === 'DELETE' && !m[2]) {
      await db.q('update app.store_products set deleted_at = now(), is_active = false where id = $1', [l.id]); // past orders keep their lines
      await recordStock(db, l.id, 0, 'deleted', l.stock);
      return ok({ id: l.id, deleted: true });
    }
    return null;
  }

  if (method === 'GET' && path === '/shopkeeper/orders') {
    const page = paging(query);
    const group = GROUPS[query.status];
    const rows = await db.q(
      `select o.*, u.full_name as customer_name, count(*) over () as total_rows from app.orders o join app.users u on u.id = o.user_id
       where o.store_id = $1 and not o.unpaid ${group ? `and o.status in (${sqlList(group)})` : ''} order by o.placed_at desc, o.id desc limit ${page.pageSize} offset ${page.offset}`,
      [store.id]
    );
    return ok(paged(rows, page, orderSummary));
  }
  m = /^\/shopkeeper\/orders\/([^/]+)(\/actions|\/pickup-otp\/verify)?$/.exec(path);
  if (m) {
    const o = await loadOrder(db, 'o.id = $1 and o.store_id = $2 and not o.unpaid', [decodeURIComponent(m[1]), store.id], { lock: method === 'POST' });
    if (!o) return notFound('Order not found.');
    if (method === 'GET' && !m[2]) return ok(await shopOrder(db, o));
    if (method === 'POST' && m[2] === '/actions') return orderAction(c, o);
    if (method === 'POST' && m[2]) return verifyPickup(c, user, o);
  }
  return null;
}

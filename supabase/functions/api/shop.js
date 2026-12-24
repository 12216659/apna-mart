// /shopkeeper – a shopkeeper's own store: dashboard, settings, products, stock, orders, earnings.
// Only an approved shopkeeper, only their own store; order actions follow a fixed state machine.
import { ACTIVE_STATUSES, CANCELLED_STATUSES, COMPLETED_STATUSES, PHONE_RE, TZ, dateRange, fail, invalid, invalidField, iso, istDate, istTime, json, like, maskPhone, newId, notFound, ok, paged, paging, params, settings, sqlList, text, uploadImage, validImageUrl } from './lib.js';
import { DAYS, LISTING, deliveryOption, hoursLabel, loadStore, pickupOption, stockStatus, storeProduct, withSizes } from './catalog.js';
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

  const type = { confirmed: 'order_accepted', preparing: 'order_preparing', rejected: 'order_rejected', ready_for_pickup: 'order_ready_pickup', collected: 'order_collected' }[next];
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
  id: String(s.id),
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
const MAX_SIZES = 10;
const shopSize = (l) => ({
  id: l.id,
  productId: l.product_id,
  unitLabel: l.unit_label,
  price: l.price,
  mrp: l.mrp,
  availableQuantity: l.stock,
  stockStatus: stockStatus(l.stock),
  lowStockThreshold: l.low_stock_threshold,
  isLowStock: isLow(l),
  isActive: l.is_active && !l.is_blocked,
});
const shopProduct = ({ sizes = [], ...l }) => ({
  ...storeProduct(l),
  subcategory: l.subcategory,
  isActive: l.is_active && !l.is_blocked,
  isBlocked: l.is_blocked, // hidden by Apna Mart: the shop can't turn it back on
  lowStockThreshold: l.low_stock_threshold,
  isLowStock: isLow(l),
  isCustom: l.is_custom,
  stockStatus: stockStatus(l.stock),
  sizes: sizes.map(shopSize), // every size incl. hidden ones; empty = sold in one size
});
const FROM_LISTINGS = 'from app.listings l join app.stores s on s.id = l.store_id';
const loadMine = (db, storeId, id) => db.one(`select ${LISTING} ${FROM_LISTINGS} where l.id = $1 and l.store_id = $2 and not l.is_removed`, [id, storeId]);
const showMine = async (db, storeId, id) => shopProduct((await withSizes(db, [await loadMine(db, storeId, id)], { sellable: false }))[0]);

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
  // categoryId: one id or several, comma separated (at most 20)
  const cats = [...new Set(String(query.categoryId || '').split(',').map((c) => c.trim()).filter(Boolean))].slice(0, 20);
  if (cats.length) where.push(`l.category_id in (${cats.map((c) => p.add(c)).join(', ')})`);
  if (text(query.q)) where.push(`(l.name || ' ' || coalesce(l.brand, '')) ilike ${p.add(like(text(query.q).slice(0, 60)))}`);
  const rows = await db.q(
    `select x.*, count(*) over () as total from (
       select distinct on (l.family_id) ${LISTING} ${FROM_LISTINGS} where ${where.join(' and ')} order by l.family_id, (l.is_active and not l.is_blocked) desc, l.variant_position, l.id
     ) x order by (x.is_active and not x.is_blocked) desc, lower(x.name), x.id limit ${page.pageSize} offset ${page.offset}`,
    p.values
  );
  return ok(paged(await withSizes(db, rows, { sellable: false }), page, shopProduct));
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
/** Saves the detail fields present in `body` on the product itself (or on several: the sizes of one product). */
export async function saveProductDetails(db, productIds, body, keys = Object.keys(DETAIL_COLUMNS)) {
  const present = keys.filter((k) => k in body && !(k === 'mrp' && body.mrp == null));
  if (!present.length) return;
  const value = (k) => (k === 'mrp' ? body.mrp : NOT_NULL.includes(k) ? text(body[k]) : text(body[k]) || null);
  await db.q(`update app.products set ${present.map((k, i) => `${DETAIL_COLUMNS[k]} = $${i + 2}`).join(', ')} where id in (select jsonb_array_elements_text($1::text::jsonb))`, [json([productIds].flat()), ...present.map(value)]);
}

/** The ids of every size of a product (just its own id when it has one size); of a catalogue product: in every shop. */
export const familyOf = async (db, productId) =>
  (await db.q('select v.id from app.products v where v.deleted_at is null and coalesce(v.variant_group_id, v.id) = (select coalesce(p.variant_group_id, p.id) from app.products p where p.id = $1) order by v.variant_position, v.id', [productId])).map((r) => r.id);
/** Another size of the same product already has this name (two shops may give a catalogue product the same size). */
export const sizeNameTaken = async (db, productId, label) =>
  Boolean(await db.one('select 1 as x from app.products v join app.products p on coalesce(p.variant_group_id, p.id) = coalesce(v.variant_group_id, v.id) where p.id = $1 and v.id <> p.id and v.deleted_at is null and lower(v.unit_label) = lower($2) and (v.owner_store_id = p.owner_store_id or v.owner_store_id is null or p.owner_store_id is null)', [productId, text(label)]));
export const SAME_SIZE = 'Each size needs a different name.';

const MAX_PRICE = 100000;
const validPrice = (v) => Number.isFinite(v) && v > 0 && v <= MAX_PRICE;
const CATALOGUE_ONLY = 'Details of catalogue products are managed by Apna Mart.';
const DETAILS = ['name', 'brand', 'unitLabel', 'categoryId', 'description', 'subcategory', 'imageUrl'];
const SHARED = DETAILS.filter((k) => k !== 'unitLabel'); // the same for every size
/** Details of a catalogue product a shop can't change; it may use its own pack size and description. */
const APNA_MART = SHARED.filter((k) => k !== 'description');
/** The catalogue's own product, shared by all shops: a shop's pack size and description are kept with its price. */
const isShared = (l) => !l.is_custom && !l.variant_group_id;

/** Price, MRP and stock numbers of a product or of one size. */
function numberProblems(body, current = null) {
  const creating = !current;
  const e = {};
  if ((creating || 'price' in body) && !validPrice(body.price)) e.price = 'Enter a price between ₹1 and ₹1,00,000.';
  if (body.mrp != null && !validPrice(body.mrp)) e.mrp = 'Enter a valid MRP.';
  if (creating && !whole(body.stock, 0, 10000)) e.stock = 'Opening stock must be 0–10,000.';
  if ('lowStockThreshold' in body && !whole(body.lowStockThreshold, 0, 1000)) e.lowStockThreshold = 'Enter 0–1000.';
  if (current && 'stockChange' in body && !whole(body.stockChange, -100000, 100000)) e.stock = 'Enter a whole number, 0 or more.';
  const price = 'price' in body ? body.price : current?.price;
  const mrp = 'mrp' in body ? body.mrp : current?.mrp;
  if (!e.mrp && mrp != null && Number(mrp) < Number(price)) e.mrp = 'MRP can’t be lower than the price.';
  return e;
}

async function productProblems(db, body, current = null) {
  let e = {};
  if (current && !current.is_custom && APNA_MART.some((k) => k in body)) e.name = CATALOGUE_ONLY;
  else e = await productDetailProblems(db, body, { creating: !current });
  if (!e.unitLabel && current && 'unitLabel' in body) {
    const same = await db.one('select 1 as x from app.listings l where l.store_id = $1 and l.family_id = $2 and l.id <> $3 and not l.is_removed and lower(l.unit_label) = lower($4)', [current.store_id, current.family_id, current.id, text(body.unitLabel)]);
    if (same) e.unitLabel = SAME_SIZE;
  }
  Object.assign(e, numberProblems(body, current));
  return Object.keys(e).length ? e : null;
}

/** Problems with the sizes a form sends; `current` = the sizes the product has. Keys look like `sizes.1.price`. */
function sizeProblems(sizes, current = []) {
  if (!Array.isArray(sizes) || !sizes.length || sizes.some((s) => !s || typeof s !== 'object')) return { sizes: 'Add the sizes of this product.' };
  const e = {};
  const ids = sizes.filter((s) => s.id).map((s) => s.id);
  if (new Set(ids).size !== ids.length || ids.some((id) => !current.some((l) => l.id === id))) return { sizes: 'A size was removed meanwhile. Reload the product and try again.' };
  const count = current.length + sizes.length - ids.length;
  if (count < 2) e.sizes = 'Add at least 2 sizes.';
  if (count > MAX_SIZES) e.sizes = `A product can have up to ${MAX_SIZES} sizes.`;
  const taken = new Set(current.filter((l) => !ids.includes(l.id)).map((l) => l.unit_label.toLowerCase()));
  sizes.forEach((s, i) => {
    const l = current.find((x) => x.id === s.id) || null;
    const own = numberProblems(s, l);
    const label = text('unitLabel' in s ? s.unitLabel : l?.unit_label);
    if (!label || label.length > 30) own.unitLabel = 'Enter the size, e.g. 1 kg.';
    else if (taken.has(label.toLowerCase())) own.unitLabel = SAME_SIZE;
    taken.add(label.toLowerCase());
    Object.entries(own).forEach(([k, message]) => (e[`sizes.${i}.${k}`] = message));
  });
  return e;
}

const recordStock = (db, id, change, reason, balance, note = null) => db.q('insert into app.stock_history (store_product_id, change, reason, balance, note) values ($1, $2, $3, $4, $5)', [id, change, reason, balance, note]);

const addListing = async (db, store, productId, s) => {
  const id = `sp_${store.id}_${productId}`;
  await db.q('insert into app.store_products (id, store_id, product_id, price, stock, low_stock_threshold, is_active) values ($1, $2, $3, $4, $5, $6, $7)', [id, store.id, productId, s.price, s.stock, s.lowStockThreshold ?? 5, s.isActive !== false]);
  await recordStock(db, id, s.stock, 'initial', s.stock);
  return id;
};
/** A new size, the shop's own: name, photo, category (and a block by Apna Mart) are the ones of the product it belongs to. */
async function addSize(db, store, groupId, s) {
  const productId = newId('pc');
  await db.q(
    `insert into app.products (id, category_id, name, brand, description, subcategory, image_url, owner_store_id, blocked_at, blocked_reason, blocked_by, unit_label, mrp, variant_group_id, variant_position)
     select $1, p.category_id, p.name, p.brand, p.description, p.subcategory, p.image_url, $5, p.blocked_at, p.blocked_reason, p.blocked_by, $3, $4, p.id,
       (select coalesce(max(v.variant_position), 0) + 1 from app.products v where v.variant_group_id = p.id) from app.products p where p.id = $2`,
    [productId, groupId, text(s.unitLabel), s.mrp ?? s.price, store.id]
  );
  await addListing(db, store, productId, s);
}

async function createProduct(c, store) {
  const { db } = c;
  const sizes = 'sizes' in c.body ? c.body.sizes : null;
  if ('sizes' in c.body) {
    const problems = { ...(await productDetailProblems(db, { ...c.body, unitLabel: '-' }, { creating: true })), ...sizeProblems(sizes) };
    if (Object.keys(problems).length) return invalid(problems);
  }
  const { unitLabel, price, mrp, stock, lowStockThreshold, isActive } = sizes?.[0] || {};
  const body = sizes ? { ...c.body, unitLabel, price, mrp, stock, lowStockThreshold, isActive } : c.body; // the first size is the product itself
  const problems = sizes ? null : await productProblems(db, body); // sizes were checked above
  if (problems) return invalid(problems);
  const productId = newId('pc');
  await db.q('insert into app.products (id, category_id, name, unit_label, mrp, owner_store_id) values ($1, $2, $3, $4, $5, $6)', [productId, body.categoryId, text(body.name), text(body.unitLabel), body.mrp ?? body.price, store.id]);
  await saveProductDetails(db, productId, body, ['brand', 'description', 'subcategory', 'imageUrl']);
  const id = await addListing(db, store, productId, body);
  if (sizes) {
    await db.q('update app.products set variant_group_id = id where id = $1', [productId]);
    for (const s of sizes.slice(1)) await addSize(db, store, productId, s);
  }
  return ok(await showMine(db, store.id, id), 201);
}

async function saveListing(db, l, body) {
  await db.q(`update app.store_products set price = $2, is_active = $3, low_stock_threshold = $4 ${'mrp' in body ? ', mrp = $5' : ''} where id = $1`, [
    l.id,
    body.price ?? l.price,
    'isActive' in body ? Boolean(body.isActive) : l.is_active,
    body.lowStockThreshold ?? l.low_stock_threshold,
    ...('mrp' in body ? [body.mrp] : []),
  ]);
  if (isShared(l) && 'unitLabel' in body) await db.q('update app.store_products x set unit_label = nullif($2, p.unit_label) from app.products p where x.id = $1 and p.id = x.product_id', [l.id, text(body.unitLabel)]);
  if (!body.stockChange) return;
  // The form's stock is saved as a change, so an order placed meanwhile still counts.
  const row = await db.one('update app.store_products x set stock = greatest(0, o.stock + $2) from (select id, stock from app.store_products where id = $1 for update) o where x.id = o.id returning x.stock, x.stock - o.stock as change', [l.id, body.stockChange]);
  if (row.change) await recordStock(db, l.id, row.change, 'correction', row.stock);
}
/** A shop's own description of a catalogue product, the same for every size it sells (`l` = one of them). */
async function saveShopDescription(db, l, body) {
  if ('description' in body) await db.q('update app.store_products x set description = nullif($2, p.description) from app.products p where x.id = $1 and p.id = x.product_id', [l.id, text(body.description)]);
  await db.q('update app.store_products x set description = (select o.description from app.store_products o where o.id = $1) from app.listings m where m.id = x.id and m.store_id = $2 and m.family_id = $3 and not m.is_removed', [l.id, l.store_id, l.family_id]);
}
const productBlocked = () => fail(409, 'PRODUCT_BLOCKED', 'Apna Mart has hidden this product. Contact support to restore it.');

/** Saves a product with its sizes in one go: sizes with an `id` are changed, the others are added. Nothing is removed here. */
async function updateSizes(c, store, l) {
  const { db, body } = c;
  if (!l.is_custom && APNA_MART.some((k) => k in body)) return invalid({ name: CATALOGUE_ONLY });
  const groupId = l.family_id;
  await db.one('select p.id from app.products p where p.id = $1 for update', [groupId]); // one change at a time
  const current = await db.q(`select ${LISTING} ${FROM_LISTINGS} where l.store_id = $1 and l.family_id = $2 and not l.is_removed order by l.variant_position, l.id`, [store.id, groupId]);
  const shared = Object.fromEntries(SHARED.filter((k) => k in body).map((k) => [k, body[k]]));
  const problems = { ...(await productDetailProblems(db, shared, { creating: false })), ...sizeProblems(body.sizes, current) };
  if (Object.keys(problems).length) return invalid(problems);
  if (l.is_blocked && body.sizes.some((s) => s.id && s.isActive === true)) return productBlocked();

  if (l.is_custom && !l.variant_group_id) await db.q('update app.products set variant_group_id = id where id = $1', [groupId]);
  const changes = body.sizes.filter((s) => s.id).map((s) => [current.find((x) => x.id === s.id), s]);
  const renamed = changes.filter(([x, s]) => !isShared(x) && 'unitLabel' in s && text(s.unitLabel) !== x.unit_label);
  for (const [x] of renamed) await db.q('update app.products set unit_label = id where id = $1', [x.product_id]); // so two sizes can swap names
  for (const [x, s] of renamed) await saveProductDetails(db, x.product_id, s, ['unitLabel']);
  for (const [x, s] of changes) await saveListing(db, x, s);
  if (l.is_custom) await saveProductDetails(db, current.map((x) => x.product_id), shared, SHARED);
  for (const s of body.sizes.filter((x) => !x.id)) await addSize(db, store, groupId, s);
  if (!l.is_custom) await saveShopDescription(db, l, body);
  return ok(await showMine(db, store.id, l.id));
}

async function updateProduct(c, store, l) {
  const { db, body } = c;
  if ('sizes' in body) return updateSizes(c, store, l);
  const problems = await productProblems(db, body, l);
  if (problems) return invalid(problems);
  if (body.isActive === true && l.is_blocked) return productBlocked();
  if (!isShared(l)) await saveProductDetails(db, l.product_id, body, ['unitLabel']);
  if (!l.is_custom) await saveShopDescription(db, l, body);
  else {
    await saveProductDetails(db, await familyOf(db, l.product_id), body, SHARED); // every size keeps the same name, photo, …
  }
  await saveListing(db, l, body);
  return ok(await showMine(db, store.id, l.id));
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
  return ok(await showMine(db, store.id, l.id));
}

/** Removes a product, or only one of its sizes (`?sizes=all` removes them all). Past orders keep their lines. */
async function removeProduct({ db, query }, store, l) {
  const { sizes } = (await withSizes(db, [l], { sellable: false }))[0];
  for (const x of query.sizes === 'all' && sizes.length ? sizes : [l]) {
    await db.q('update app.store_products set deleted_at = now(), is_active = false where id = $1', [x.id]);
    if (x.variant_group_id) await db.q('update app.products set deleted_at = now() where id = $1', [x.product_id]); // the shop's own size: frees its name
    await recordStock(db, x.id, 0, 'deleted', x.stock);
  }
  return ok({ id: l.id, deleted: true });
}

// ---------------------------------------------------------------- dashboard and earnings
async function dashboard(db, store) {
  const start = istTime(istDate(), '00:00').toISOString();
  const products = await db.one(
    `select count(distinct family_id)::int as products, count(distinct family_id) filter (where is_active and not is_blocked)::int as active, count(*) filter (where is_active and stock = 0)::int as out,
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
    store: { id: String(store.id), name: store.name, isOpen: store.availability === 'open', availability: store.availability, isActive: store.is_active, category: store.category, hoursLabel: hoursLabel(store.hours) },
    totals: { products: products.products, activeProducts: products.active, outOfStock: products.out, orders: o.orders, completedOrders: o.completed, sales: o.sales },
    today: { orders: o.today_orders, revenue: o.today_revenue, completed: o.today_completed },
    newOrders: o.fresh,
    activeOrders: o.active,
    recentNew: recent.map(orderSummary),
    lowStockCount: products.low,
    lowStock: (await withSizes(db, low, { sellable: false })).map(shopProduct),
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
    if (method === 'GET' && !m[2]) return ok(await showMine(db, store.id, l.id));
    if (method === 'PATCH' && !m[2]) return updateProduct(c, store, l);
    if (method === 'POST' && m[2] === '/stock') return changeStock(c, store, l);
    if (method === 'GET' && m[2] === '/stock-history') {
      const page = paging(query);
      const rows = await db.q(`select *, count(*) over () as total from app.stock_history where store_product_id = $1 order by id desc limit ${page.pageSize} offset ${page.offset}`, [l.id]);
      return ok(paged(rows, page, (h) => ({ id: String(h.id), at: iso(h.created_at), change: h.change, reason: h.reason, note: h.note, orderNumber: h.order_number, balance: h.balance })));
    }
    if (method === 'DELETE' && !m[2]) return removeProduct(c, store, l);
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

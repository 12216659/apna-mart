// DEV-ONLY fake /shopkeeper endpoints (docs/API_CONTRACT_DRAFT.md, F7).
// Applies the rules the real backend must apply: only an APPROVED shopkeeper can manage, and only
// their own store; order actions follow a fixed state machine (backend lists `allowedActions`);
// stock can never go negative; every stock change is recorded in history; customers see the
// shop's edits (price, stock, active flag, store settings) through the same catalogue.
import { fail, load, maskPhone, ok, PHONE_RE, randomIdFor, save, userFromAuth } from './mockAuth';
import { notify } from './mockNotify';
import { CATEGORY, INVENTORY, PRODUCT, STORE, STORE_AVAILABILITY, descriptionOf, familyOf, hoursLabelFor, isCatalogue, onePerProduct, platformSettings, sizesOf, stockStatus, storeProduct, syncCatalog, unitOf } from './mockCatalog';
import { deliveryView } from './mockOrders';
import { attemptsLeft, isExpired, issueOtp, otpRecord, verifyOtp } from './mockDeliveryOtp';
import { realOrders, refundIfPaid, releaseStock } from './mockPayments';
import { handleShopApplications } from './mockShopApplications';
import { handleShopServiceRange, storeRangeFields } from './mockServiceRange';

const STOCK_REASONS = ['restock', 'damaged', 'correction', 'returned', 'sold_offline'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const GROUPS = {
  new: ['placed'],
  active: ['confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery'],
  completed: ['delivered', 'collected'],
  cancelled: ['cancelled', 'rejected'],
};

/** What the shop may do next. Delivery handoff after "ready" belongs to the partner (F8). */
export function allowedActions(order) {
  switch (order.status) {
    case 'placed':
      return ['accept', 'reject'];
    case 'confirmed':
      return ['start_preparing', 'reject'];
    case 'preparing':
      return ['mark_ready'];
    case 'ready_for_pickup':
      // Store pickup: "collected" only unlocks after the backend has verified the customer's pickup OTP.
      return order.pickupVerifiedAt ? ['mark_collected'] : [];
    default:
      return [];
  }
}

/** Appends a stock history entry (balance = stock after the change). */
export function recordStock(db, storeProductId, change, reason, { note = null, orderNumber = null, balance } = {}) {
  db.stockHistory = db.stockHistory || {};
  const list = (db.stockHistory[storeProductId] = db.stockHistory[storeProductId] || []);
  list.unshift({ id: randomIdFor('stk'), at: new Date().toISOString(), change, reason, note, orderNumber, balance });
  if (list.length > 200) list.length = 200;
}

const paginate = (list, q) => {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(q.pageSize) || 20));
  return { items: list.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: list.length, hasMore: page * pageSize < list.length };
};

const feeLabel = (fee) => (Number(fee) > 0 ? `₹${Number(fee)} delivery fee` : 'Free delivery');

function shopStore(s) {
  return {
    id: s.id,
    name: s.name,
    category: s.category,
    address: s.address,
    latitude: s.latitude,
    longitude: s.longitude,
    phone: s.phone || null,
    isOpen: s.isOpen,
    availability: s.availability,
    hours: DAYS.map((day) => {
      const h = (s.hours || []).find((x) => x.day === day) || { day, open: '09:00', close: '21:00', closed: true };
      return { day, open: h.open, close: h.close, closed: Boolean(h.closed) };
    }),
    hoursLabel: s.hoursLabel,
    minOrderAmount: s.minOrderAmount,
    delivery: { available: s.delivery.available, fee: s.delivery.fee ?? 0, feeLabel: s.delivery.feeLabel, description: s.delivery.description },
    pickup: { available: s.pickup.available, instructions: s.pickup.instructions || '' },
  };
}

const MAX_SIZES = 10;
const SAME_SIZE = 'Each size needs a different name.';
const SHARED = ['name', 'brand', 'categoryId', 'description', 'subcategory', 'imageUrl']; // the same for every size
const isLow = (i) => i.isActive !== false && i.availableQuantity <= (i.lowStockThreshold ?? 5);
/** The catalogue's own product, shared by all shops: a shop's pack size and description are kept with its price. */
const isShared = (i) => !PRODUCT[i.productId].isCustom;
const shopSize = (i) => ({
  id: i.id,
  productId: i.productId,
  unitLabel: unitOf(i),
  price: i.price,
  mrp: i.mrp ?? PRODUCT[i.productId].mrp,
  availableQuantity: i.availableQuantity,
  stockStatus: stockStatus(i.availableQuantity),
  lowStockThreshold: i.lowStockThreshold ?? 5,
  isLowStock: isLow(i),
  isActive: i.isActive !== false && !i.blocked,
});

function shopProduct(inv) {
  const p = PRODUCT[inv.productId];
  return {
    ...storeProduct(inv),
    subcategory: p.subcategory || null,
    isActive: inv.isActive !== false && !inv.blocked,
    isBlocked: Boolean(inv.blocked), // hidden by Apna Mart moderation (F10b) – shop can't re-enable
    lowStockThreshold: inv.lowStockThreshold ?? 5,
    isLowStock: inv.isActive !== false && inv.availableQuantity <= (inv.lowStockThreshold ?? 5),
    isCustom: !isCatalogue(inv.productId),
    stockStatus: stockStatus(inv.availableQuantity),
    sizes: sizesOf(inv, INVENTORY.filter((i) => !i.deleted)).map(shopSize), // every size incl. hidden ones; empty = sold in one size
  };
}

function shopOrderSummary(db, o) {
  const customer = db.users.find((u) => u.id === o.userId);
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    customerName: customer?.fullName || 'Customer',
    placedAt: o.placedAt,
    itemCount: o.itemCount,
    total: o.total,
    status: o.status,
    fulfilment: o.fulfilment,
    paymentStatusLabel: o.payment.label,
    pickupVerified: Boolean(o.pickupVerifiedAt),
    pickupSlot: o.pickupSlot || null,
    arrivedAt: o.arrivedAt || null,
  };
}

/** What the shop may know about the pickup OTP: its state only – never the code, hash or salt. */
function pickupOtpState(db, o) {
  if (o.fulfilment !== 'pickup') return null;
  const rec = otpRecord(db, o.id, 'pickup');
  const by = o.pickupVerifiedBy ? db.users.find((u) => u.id === o.pickupVerifiedBy) : null;
  return {
    required: true,
    verified: Boolean(o.pickupVerifiedAt),
    verifiedAt: o.pickupVerifiedAt || null,
    verifiedByName: by?.fullName || null,
    attemptsLeft: attemptsLeft(rec),
    expired: !o.pickupVerifiedAt && isExpired(rec),
    locked: attemptsLeft(rec) === 0,
  };
}

function shopOrder(db, o) {
  const customer = db.users.find((u) => u.id === o.userId);
  const { userId: _u, delivery, pickupVerifiedBy: _v, ...rest } = o;
  return {
    ...rest,
    delivery: deliveryView(delivery),
    customer: { name: customer?.fullName || 'Customer', phoneMasked: maskPhone(customer?.phone || '') },
    pickupOtp: pickupOtpState(db, o),
    allowedActions: allowedActions(o),
  };
}

const PICKUP_ERRORS = {
  OTP_INVALID: [400, 'Incorrect pickup OTP. Please try again.'],
  OTP_ATTEMPTS_EXCEEDED: [429, 'Too many incorrect pickup OTPs. Ask the customer to get a new OTP in their app.'],
  OTP_EXPIRED: [410, 'This pickup OTP has expired. Ask the customer to get a new OTP in their app.'],
  OTP_ALREADY_USED: [409, 'This pickup OTP has already been used.'],
  OTP_NOT_AVAILABLE: [409, 'There is no pickup OTP for this order. Ask the customer to open the order in their app.'],
};

const sameDay = (iso, d) => new Date(iso).toDateString() === d.toDateString();
const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function validateStorePatch(body) {
  const e = {};
  if ('name' in body && (!body.name || String(body.name).trim().length < 2 || String(body.name).length > 60)) e.name = 'Store name must be 2–60 characters.';
  if ('phone' in body && body.phone && !PHONE_RE.test(body.phone)) e.phone = 'Enter a valid mobile number.';
  // The range is never changed directly: POST /shopkeeper/store/service-range asks an admin.
  if ('serviceRadiusMetres' in body) e.serviceRadiusMetres = 'Service range changes need Apna Mart approval. Send a range change request.';
  if ('availability' in body && !STORE_AVAILABILITY.includes(body.availability)) e.availability = 'Choose open, closed or temporarily unavailable.';
  if ('minOrderAmount' in body && !(Number.isInteger(body.minOrderAmount) && body.minOrderAmount >= 0 && body.minOrderAmount <= 5000)) e.minOrderAmount = 'Minimum order must be ₹0–₹5000.';
  if ('hours' in body) {
    const ok7 = Array.isArray(body.hours) && body.hours.length === 7 && DAYS.every((d, i) => body.hours[i]?.day === d);
    const bad = !ok7 || body.hours.some((h) => !h.closed && (!TIME_RE.test(h.open) || !TIME_RE.test(h.close) || h.open >= h.close));
    if (bad) e.hours = 'Each open day needs an opening time before its closing time (HH:MM).';
  }
  if (body.delivery) {
    const f = body.delivery.fee;
    if (!(Number.isInteger(f) && f >= 0 && f <= 200)) e.deliveryFee = 'Delivery fee must be ₹0–₹200.';
    if ((body.delivery.description || '').length > 120) e.deliveryDescription = 'Keep it under 120 characters.';
  }
  if (body.pickup && (body.pickup.instructions || '').length > 200) e.pickupInstructions = 'Keep it under 200 characters.';
  return e;
}

function validateProduct(body, { creating, isCustom }) {
  const e = {};
  const editsDetails = ['name', 'brand', 'categoryId'].some((k) => k in body);
  if (!creating && !isCustom && editsDetails) e.name = 'Details of catalogue products are managed by Apna Mart.';
  if (creating || (isCustom && 'name' in body)) if (!body.name || String(body.name).trim().length < 2 || String(body.name).length > 80) e.name = 'Name must be 2–80 characters.';
  if (creating || 'unitLabel' in body) if (!body.unitLabel || String(body.unitLabel).trim().length < 1 || String(body.unitLabel).length > 30) e.unitLabel = 'Enter the pack size, e.g. 1 kg.';
  if (creating || (isCustom && 'categoryId' in body)) if (!CATEGORY[body.categoryId]) e.categoryId = 'Choose a category.';
  if ((body.description || '').length > 500) e.description = 'Keep it under 500 characters.';
  if ((creating || isCustom) && (body.subcategory || '').length > 40) e.subcategory = 'Keep it under 40 characters.';
  if ('imageUrl' in body && body.imageUrl != null && !/^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(String(body.imageUrl))) e.imageUrl = 'Upload the photo first.';
  if (!creating && !isCustom && ('imageUrl' in body || 'subcategory' in body)) e.name = 'Details of catalogue products are managed by Apna Mart.';
  if (creating || 'price' in body) if (!(Number.isFinite(body.price) && body.price > 0 && body.price <= 100000)) e.price = 'Enter a price between ₹1 and ₹1,00,000.';
  if (body.mrp != null && !(Number.isFinite(body.mrp) && body.mrp > 0)) e.mrp = 'Enter a valid MRP.';
  if (creating && !(Number.isInteger(body.stock) && body.stock >= 0 && body.stock <= 10000)) e.stock = 'Opening stock must be 0–10,000.';
  if ('lowStockThreshold' in body && !(Number.isInteger(body.lowStockThreshold) && body.lowStockThreshold >= 0 && body.lowStockThreshold <= 1000)) e.lowStockThreshold = 'Enter 0–1000.';
  if (!creating && 'stockChange' in body && !(Number.isInteger(body.stockChange) && Math.abs(body.stockChange) <= 100000)) e.stock = 'Enter a whole number, 0 or more.';
  return e;
}

const mrpBelowPrice = (body, inv) => {
  const price = 'price' in body ? body.price : inv?.price;
  const mrp = 'mrp' in body ? body.mrp : inv && (inv.mrp ?? PRODUCT[inv.productId].mrp);
  return mrp != null && Number(mrp) < Number(price);
};

/** Problems with the sizes a form sends; `current` = the sizes the product has. Keys look like `sizes.1.price`. */
function validateSizes(sizes, current = []) {
  if (!Array.isArray(sizes) || !sizes.length || sizes.some((s) => !s || typeof s !== 'object')) return { sizes: 'Add the sizes of this product.' };
  const e = {};
  const ids = sizes.filter((s) => s.id).map((s) => s.id);
  if (new Set(ids).size !== ids.length || ids.some((id) => !current.some((i) => i.id === id))) return { sizes: 'A size was removed meanwhile. Reload the product and try again.' };
  const count = current.length + sizes.length - ids.length;
  if (count < 2) e.sizes = 'Add at least 2 sizes.';
  if (count > MAX_SIZES) e.sizes = `A product can have up to ${MAX_SIZES} sizes.`;
  const taken = new Set(current.filter((i) => !ids.includes(i.id)).map((i) => unitOf(i).toLowerCase()));
  sizes.forEach((s, n) => {
    const inv = current.find((i) => i.id === s.id);
    const { price, mrp, stock, lowStockThreshold } = validateProduct(s, { creating: !inv, isCustom: true });
    const own = { price, mrp, stock, lowStockThreshold };
    if (!own.mrp && mrpBelowPrice(s, inv)) own.mrp = 'MRP can’t be lower than the price.';
    const label = String(('unitLabel' in s ? s.unitLabel : inv && unitOf(inv)) ?? '').trim();
    if (!label || label.length > 30) own.unitLabel = 'Enter the size, e.g. 1 kg.';
    else if (taken.has(label.toLowerCase())) own.unitLabel = SAME_SIZE;
    taken.add(label.toLowerCase());
    Object.entries(own).forEach(([k, message]) => message && (e[`sizes.${n}.${k}`] = message));
  });
  return e;
}

/** Adds a product (or one more size of a product) to the shop. */
function addProduct(db, storeId, details, s, group = null) {
  db.customSeq = (db.customSeq || 0) + 1;
  const productId = `pc_${db.customSeq}`;
  const id = `sp_${storeId}_${productId}`;
  db.shopProducts.push({ id, storeId, price: s.price, product: { ...details, id: productId, unitLabel: String(s.unitLabel).trim(), mrp: s.mrp ?? s.price, isCustom: true, ...(group || {}) } });
  db.stockAdjust[id] = s.stock;
  db.productOverrides[id] = { isActive: s.isActive !== false, lowStockThreshold: s.lowStockThreshold ?? 5 };
  recordStock(db, id, s.stock, 'initial', { balance: s.stock });
  return id;
}
const clean = (v) => (typeof v === 'string' ? v.trim() : v);
const saveNumbers = (db, inv, body) => {
  const o = (db.productOverrides[inv.id] = { ...(db.productOverrides[inv.id] || {}) });
  if ('price' in body) o.price = body.price;
  if ('mrp' in body) o.mrp = body.mrp ?? undefined;
  if ('isActive' in body) o.isActive = Boolean(body.isActive);
  if ('lowStockThreshold' in body) o.lowStockThreshold = body.lowStockThreshold;
  if ('unitLabel' in body) {
    if (isShared(inv)) o.unitLabel = clean(body.unitLabel);
    else db.shopProducts.find((x) => x.id === inv.id).product.unitLabel = clean(body.unitLabel);
  }
  // The form's stock is saved as a change, so an order placed meanwhile still counts.
  const balance = Math.max(0, inv.availableQuantity + (body.stockChange || 0));
  if (balance === inv.availableQuantity) return;
  db.stockAdjust[inv.id] = (db.stockAdjust[inv.id] || 0) + balance - inv.availableQuantity;
  recordStock(db, inv.id, balance - inv.availableQuantity, 'correction', { balance });
};

export async function handleShop(method, path, { body = {}, query = {}, headers = {} }) {
  if (!path.startsWith('/shopkeeper')) return null;
  const db = await load();
  db.orders = db.orders || [];
  syncCatalog(db);

  const application = await handleShopApplications(db, method, path, body);
  if (application) return application;
  // F7 self-registration with username + password is gone: applicants never create credentials.
  if (method === 'POST' && path === '/shopkeeper/register') return fail(410, 'GONE', 'Apply with POST /shopkeeper/applications.');

  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  if (user.role !== 'shopkeeper') return fail(403, 'FORBIDDEN', 'Only shopkeepers can do this.');
  if (user.approvalStatus !== 'approved') return fail(403, 'NOT_APPROVED', 'Your store is waiting for approval.');
  if (user.mustChangePassword) return fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Set your own password before managing your store.');
  const store = STORE[user.storeId];
  if (!store) return fail(409, 'STORE_NOT_READY', 'Your store is approved but not set up yet. Please contact support.');
  const mineInv = () => INVENTORY.filter((i) => i.storeId === store.id && !i.deleted);
  const myOrders = () => realOrders(db).filter((o) => o.store.id === store.id);
  const saveStore = async (patch) => {
    db.storeOverrides[store.id] = { ...(db.storeOverrides[store.id] || {}), ...patch };
    await save();
    syncCatalog(db);
  };

  // ---- dashboard ----
  if (method === 'GET' && path === '/shopkeeper/dashboard') {
    const today = new Date();
    const todays = myOrders().filter((o) => sameDay(o.placedAt, today));
    const counted = todays.filter((o) => !GROUPS.cancelled.includes(o.status));
    const low = mineInv()
      .filter((i) => i.isActive !== false && i.availableQuantity <= (i.lowStockThreshold ?? 5))
      .sort((a, b) => a.availableQuantity - b.availableQuantity);
    return ok({
      store: { id: store.id, name: store.name, isOpen: store.isOpen, availability: store.availability, category: store.category, hoursLabel: store.hoursLabel },
      // All-time figures from the store's own records (sales = completed orders only).
      totals: {
        products: onePerProduct(mineInv()).length,
        activeProducts: onePerProduct(mineInv().filter((i) => i.isActive !== false && !i.blocked)).length,
        outOfStock: mineInv().filter((i) => i.isActive !== false && i.availableQuantity === 0).length,
        orders: myOrders().length,
        completedOrders: myOrders().filter((o) => GROUPS.completed.includes(o.status)).length,
        sales: myOrders()
          .filter((o) => GROUPS.completed.includes(o.status))
          .reduce((n, o) => n + o.total, 0),
      },
      today: {
        orders: counted.length,
        revenue: counted.reduce((n, o) => n + o.total, 0),
        completed: todays.filter((o) => GROUPS.completed.includes(o.status)).length,
      },
      newOrders: myOrders().filter((o) => o.status === 'placed').length,
      activeOrders: myOrders().filter((o) => GROUPS.active.includes(o.status)).length,
      recentNew: myOrders()
        .filter((o) => o.status === 'placed')
        .slice(0, 5)
        .map((o) => shopOrderSummary(db, o)),
      lowStockCount: low.length,
      lowStock: low.slice(0, 8).map(shopProduct),
    });
  }

  // ---- store settings ----
  if (method === 'GET' && path === '/shopkeeper/store') return ok({ ...shopStore(store), ...storeRangeFields(db, store) });
  // Service range: request a change (admin approves) or cancel the waiting request.
  const range = await handleShopServiceRange(db, user, store, method, path, body);
  if (range) return range;
  if (method === 'PATCH' && path === '/shopkeeper/store') {
    const fieldErrors = validateStorePatch(body);
    const delivery = body.delivery ? { ...store.delivery, ...body.delivery } : store.delivery;
    const pickup = body.pickup ? { ...store.pickup, ...body.pickup } : store.pickup;
    if (!delivery.available && !pickup.available) fieldErrors.pickup = 'Offer at least one of home delivery or store pickup.';
    if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
    const patch = {};
    if ('name' in body) patch.name = String(body.name).trim();
    if ('phone' in body) patch.phone = body.phone || null;
    if ('isOpen' in body) patch.availability = body.isOpen ? 'open' : 'closed'; // older clients
    if ('availability' in body) patch.availability = body.availability;
    if ('minOrderAmount' in body) patch.minOrderAmount = body.minOrderAmount;
    if ('hours' in body) patch.hours = body.hours.map((h) => ({ day: h.day, open: h.open, close: h.close, closed: Boolean(h.closed) }));
    if (body.delivery) patch.delivery = { available: Boolean(delivery.available), fee: delivery.fee, feeLabel: feeLabel(delivery.fee), description: String(delivery.description || '').trim() };
    if (body.pickup) patch.pickup = { available: Boolean(pickup.available), fee: 0, instructions: String(pickup.instructions || '').trim() };
    await saveStore(patch);
    return ok({ ...shopStore(STORE[store.id]), ...storeRangeFields(db, STORE[store.id]), hoursLabel: hoursLabelFor(STORE[store.id].hours) });
  }

  // ---- products & inventory ----
  if (method === 'GET' && path === '/shopkeeper/products') {
    let list = mineInv();
    if (query.status === 'active') list = list.filter((i) => i.isActive !== false);
    if (query.status === 'inactive') list = list.filter((i) => i.isActive === false);
    if (query.lowStock === 'true') list = list.filter((i) => i.isActive !== false && i.availableQuantity <= (i.lowStockThreshold ?? 5));
    // stock: in (> 0) | low (1…threshold) | out (0)
    if (query.stock === 'in') list = list.filter((i) => i.availableQuantity > 0);
    if (query.stock === 'low') list = list.filter((i) => i.availableQuantity > 0 && i.availableQuantity <= (i.lowStockThreshold ?? 5));
    if (query.stock === 'out') list = list.filter((i) => i.availableQuantity === 0);
    if (query.categoryId) {
      const cats = String(query.categoryId).split(','); // one or several, comma separated
      list = list.filter((i) => cats.includes(PRODUCT[i.productId].categoryId));
    }
    if (query.q) {
      const q = String(query.q).toLowerCase();
      list = list.filter((i) => `${PRODUCT[i.productId].name} ${PRODUCT[i.productId].brand || ''}`.toLowerCase().includes(q));
    }
    const shown = (a, b) => Number(b.isActive !== false && !b.blocked) - Number(a.isActive !== false && !a.blocked) || (PRODUCT[a.productId].variantPosition || 0) - (PRODUCT[b.productId].variantPosition || 0);
    const items = onePerProduct(list, shown).map(shopProduct).sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name));
    return ok(paginate(items, query));
  }

  // Product photo upload. Dev mock: returns a data URL (the real backend stores the file and
  // returns its https URL – see the contract). JPEG/PNG/WebP, ≤ 5 MB.
  if (method === 'POST' && path === '/shopkeeper/uploads/product-image') {
    const type = String(body.contentType || '');
    const data = String(body.base64 || '');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return fail(400, 'VALIDATION_ERROR', 'Use a JPG, PNG or WebP photo.', { fieldErrors: { image: 'Use a JPG, PNG or WebP photo.' } });
    if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) return fail(400, 'VALIDATION_ERROR', 'The photo could not be read.', { fieldErrors: { image: 'The photo could not be read.' } });
    if (data.length * 0.75 > 5 * 1024 * 1024) return fail(413, 'FILE_TOO_LARGE', 'This photo is larger than 5 MB. Choose a smaller one.', { fieldErrors: { image: 'This photo is larger than 5 MB. Choose a smaller one.' } });
    return ok({ imageUrl: `data:${type};base64,${data}` }, 201);
  }

  if (method === 'POST' && path === '/shopkeeper/products') {
    const several = 'sizes' in body;
    const fieldErrors = validateProduct(several ? { ...body, unitLabel: '-', price: 1, mrp: null, stock: 0 } : body, { creating: true, isCustom: true });
    if (several) Object.assign(fieldErrors, validateSizes(body.sizes));
    else if (body.mrp != null && Number(body.mrp) < Number(body.price)) fieldErrors.mrp = 'MRP can’t be lower than the price.';
    if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
    const details = {
      categoryId: body.categoryId,
      name: String(body.name).trim(),
      brand: body.brand ? String(body.brand).trim() : null,
      description: body.description ? String(body.description).trim() : '',
      subcategory: body.subcategory ? String(body.subcategory).trim() : null,
      imageUrl: body.imageUrl || null,
    };
    const id = addProduct(db, store.id, details, several ? body.sizes[0] : body);
    if (several) {
      const first = db.shopProducts.find((x) => x.id === id).product;
      Object.assign(first, { variantGroupId: first.id, variantPosition: 0 });
      body.sizes.slice(1).forEach((s, n) => addProduct(db, store.id, details, s, { variantGroupId: first.id, variantPosition: n + 1 }));
    }
    await save();
    syncCatalog(db);
    return ok(shopProduct(INVENTORY.find((i) => i.id === id)), 201);
  }

  let m = /^\/shopkeeper\/products\/([^/]+)(\/stock|\/stock-history)?$/.exec(path);
  if (m) {
    const inv = mineInv().find((i) => i.id === decodeURIComponent(m[1]));
    if (!inv) return fail(404, 'NOT_FOUND', 'Product not found in your store.');
    const isCustom = !isCatalogue(inv.productId);

    if (method === 'GET' && !m[2]) return ok({ ...shopProduct(inv), description: descriptionOf(inv) || '' });

    const family = mineInv().filter((i) => familyOf(i.productId) === familyOf(inv.productId)); // every size this shop sells of this product
    /** A shop's own description of a catalogue product, the same for every size it sells. */
    const saveDescription = (list) => {
      const own = 'description' in body ? clean(body.description) : inv.description;
      list.forEach((id) => (db.productOverrides[id] = { ...(db.productOverrides[id] || {}), description: own }));
    };
    const saveShared = () =>
      family.forEach((i) => {
        const { product } = db.shopProducts.find((x) => x.id === i.id);
        SHARED.forEach((k) => k in body && (product[k] = clean(body[k])));
      });

    // Several sizes in one go: sizes with an `id` are changed, the others are added. Nothing is removed here.
    if (method === 'PATCH' && !m[2] && 'sizes' in body) {
      const shared = Object.fromEntries(SHARED.filter((k) => k in body).map((k) => [k, body[k]]));
      const fieldErrors = { ...validateProduct(shared, { creating: false, isCustom }), ...validateSizes(body.sizes, family) };
      if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
      if (inv.blocked && body.sizes.some((s) => s.id && s.isActive === true)) return fail(409, 'PRODUCT_BLOCKED', 'Apna Mart has hidden this product. Contact support to restore it.');
      const groupId = familyOf(inv.productId);
      if (isCustom) {
        const own = db.shopProducts.find((x) => x.id === inv.id).product;
        if (!own.variantGroupId) Object.assign(own, { variantGroupId: own.id, variantPosition: 0 });
        saveShared();
      }
      body.sizes.filter((s) => s.id).forEach((s) => {
        const i = family.find((x) => x.id === s.id);
        saveNumbers(db, i, s);
      });
      const details = Object.fromEntries(SHARED.map((k) => [k, (isCustom ? db.shopProducts.find((x) => x.id === inv.id).product : PRODUCT[groupId])[k]]));
      const added = [];
      body.sizes.filter((s) => !s.id).forEach((s) => {
        const last = Math.max(0, ...db.shopProducts.filter((x) => x.product.variantGroupId === groupId).map((x) => x.product.variantPosition));
        const id = addProduct(db, store.id, details, s, { variantGroupId: groupId, variantPosition: last + 1 });
        added.push(id);
        if (inv.blocked) db.productBlocks[id.slice(`sp_${store.id}_`.length)] = db.productBlocks[inv.productId];
      });
      if (!isCustom) saveDescription([...family.map((i) => i.id), ...added]);
      await save();
      syncCatalog(db);
      return ok(shopProduct(INVENTORY.find((i) => i.id === inv.id)));
    }

    if (method === 'PATCH' && !m[2]) {
      const fieldErrors = validateProduct(body, { creating: false, isCustom });
      if ('unitLabel' in body && family.some((i) => i.id !== inv.id && unitOf(i).toLowerCase() === String(body.unitLabel).trim().toLowerCase())) fieldErrors.unitLabel = SAME_SIZE;
      if (mrpBelowPrice(body, inv)) fieldErrors.mrp = 'MRP can’t be lower than the price.';
      if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
      if (body.isActive === true && inv.blocked) return fail(409, 'PRODUCT_BLOCKED', 'Apna Mart has hidden this product. Contact support to restore it.');
      saveNumbers(db, inv, body);
      if (isCustom) saveShared();
      else saveDescription(family.map((i) => i.id));
      await save();
      syncCatalog(db);
      return ok(shopProduct(INVENTORY.find((i) => i.id === inv.id)));
    }

    if (method === 'POST' && m[2] === '/stock') {
      const change = Number(body.change);
      const fieldErrors = {};
      if (!Number.isInteger(change) || change === 0 || Math.abs(change) > 10000) fieldErrors.change = 'Enter a whole number other than 0.';
      if (!STOCK_REASONS.includes(body.reason)) fieldErrors.reason = 'Choose a reason.';
      if ((body.note || '').length > 120) fieldErrors.note = 'Keep the note under 120 characters.';
      if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
      const balance = inv.availableQuantity + change;
      if (balance < 0) return fail(409, 'STOCK_NEGATIVE', `Stock can't go below 0. Only ${inv.availableQuantity} in stock.`, { details: { available: inv.availableQuantity } });
      db.stockAdjust[inv.id] = (db.stockAdjust[inv.id] || 0) + change;
      recordStock(db, inv.id, change, body.reason, { note: body.note ? String(body.note).trim() : null, balance });
      await save();
      syncCatalog(db);
      return ok(shopProduct(INVENTORY.find((i) => i.id === inv.id)));
    }

    if (method === 'GET' && m[2] === '/stock-history') return ok(paginate((db.stockHistory || {})[inv.id] || [], query));

    // Soft delete: hidden from customers and from the shop's lists; past orders keep their lines.
    if (method === 'DELETE' && !m[2]) {
      // Only this size, unless `?sizes=all`.
      (query.sizes === 'all' ? family : [inv]).forEach((i) => {
        db.productOverrides[i.id] = { ...(db.productOverrides[i.id] || {}), deleted: true, deletedAt: new Date().toISOString() };
        if (PRODUCT[i.productId].variantGroupId) db.shopProducts.find((x) => x.id === i.id).product.removed = true;
        recordStock(db, i.id, 0, 'deleted', { balance: i.availableQuantity });
      });
      await save();
      syncCatalog(db);
      return ok({ id: inv.id, deleted: true });
    }
    return null;
  }

  // ---- orders ----
  if (method === 'GET' && path === '/shopkeeper/orders') {
    const group = GROUPS[query.status];
    const list = (group ? myOrders().filter((o) => group.includes(o.status)) : myOrders()).map((o) => shopOrderSummary(db, o));
    return ok(paginate(list, query));
  }

  m = /^\/shopkeeper\/orders\/([^/]+)(\/actions|\/pickup-otp\/verify)?$/.exec(path);
  if (m) {
    const order = myOrders().find((o) => o.id === decodeURIComponent(m[1]));
    if (!order) return fail(404, 'NOT_FOUND', 'Order not found.');
    if (method === 'GET' && !m[2]) return ok(shopOrder(db, order));

    // Store pickup: the shopkeeper types the OTP the customer reads out; the backend checks it.
    if (method === 'POST' && m[2] === '/pickup-otp/verify') {
      if (order.fulfilment !== 'pickup') return fail(409, 'NOT_PICKUP_ORDER', 'This is a delivery order. The delivery partner verifies the customer’s delivery OTP.');
      if (order.pickupVerifiedAt) return fail(409, 'OTP_ALREADY_USED', 'Pickup is already verified for this order.');
      if (order.status !== 'ready_for_pickup') {
        return fail(409, 'NOT_READY', 'Mark the order ready for pickup before verifying the customer’s OTP.', { details: { status: order.status } });
      }
      const result = await verifyOtp(db, order, body.otp, user.id, 'pickup');
      if (!result.ok) {
        await save(); // the wrong attempt counts
        const [status, message] = PICKUP_ERRORS[result.code] || PICKUP_ERRORS.OTP_INVALID;
        return fail(status, result.code, message, { details: { attemptsLeft: result.attemptsLeft ?? null } });
      }
      // Same step as the OTP check (one transaction in the real backend): re-check, then record.
      if (order.pickupVerifiedAt || order.status !== 'ready_for_pickup') return fail(409, 'OTP_ALREADY_USED', 'Pickup is already verified for this order.');
      order.pickupVerifiedAt = result.verifiedAt;
      order.pickupVerifiedBy = user.id;
      notify(db, order.userId, 'order_pickup_verified', { title: `Order ${order.orderNumber}`, body: `${store.name} verified your pickup OTP.`, params: { number: order.orderNumber, store: store.name }, data: { orderId: order.id } });
      await save();
      return ok(shopOrder(db, order));
    }

    if (method === 'POST' && m[2] === '/actions') {
      const action = body.action;
      if (!allowedActions(order).includes(action)) {
        return fail(409, 'INVALID_TRANSITION', 'This order has changed. Refresh to see what you can do now.', { details: { status: order.status, allowedActions: allowedActions(order) } });
      }
      // Defence in depth: never "collected" without a verified pickup OTP, whatever the client sends.
      if (action === 'mark_collected' && (order.fulfilment !== 'pickup' || !order.pickupVerifiedAt)) {
        return fail(409, 'PICKUP_OTP_REQUIRED', 'Verify the customer’s pickup OTP before handing over the order.');
      }
      const reason = String(body.reason || '').trim();
      if (action === 'reject' && (reason.length < 3 || reason.length > 200)) {
        return fail(400, 'VALIDATION_ERROR', 'Tell the customer why (3–200 characters).', { fieldErrors: { reason: 'Tell the customer why (3–200 characters).' } });
      }
      const next = {
        accept: 'confirmed',
        reject: 'rejected',
        start_preparing: 'preparing',
        mark_ready: order.fulfilment === 'pickup' ? 'ready_for_pickup' : 'ready',
        mark_collected: 'collected',
      }[action];
      const now = new Date().toISOString();
      order.status = next;
      order.statusHistory.push({ status: next, at: now });
      const toCustomer = { confirmed: 'order_accepted', preparing: 'order_preparing', rejected: 'order_rejected', ready_for_pickup: 'order_ready_pickup', collected: 'order_collected' }[next];
      if (toCustomer) {
        notify(db, order.userId, toCustomer, { title: `Order ${order.orderNumber}`, body: `${store.name}: ${next.replace(/_/g, ' ')}`, params: { number: order.orderNumber, store: store.name, reason: reason || '' }, data: { orderId: order.id } });
      }
      if (next === 'ready') {
        // Tell online partners a delivery is waiting (the backend would pick nearby ones).
        Object.entries(db.partners || {}).forEach(([uid, p]) => {
          if (p.online) notify(db, uid, 'delivery_request', { title: 'New delivery request', body: `Pick up from ${store.name}.`, params: { store: store.name }, data: { route: 'DeliveryDashboard' } });
        });
      }
      order.canCancel = false;
      if (action === 'reject') {
        order.rejectReason = reason;
        refundIfPaid(order);
        releaseStock(db, order);
      }
      if (next === 'ready_for_pickup' && !otpRecord(db, order.id, 'pickup')) await issueOtp(db, order, { kind: 'pickup' }); // older orders
      if (action === 'mark_collected') {
        order.completedAt = now;
        order.payment = { ...order.payment, status: 'paid' };
      }
      await save();
      syncCatalog(db);
      return ok(shopOrder(db, order));
    }
    return null;
  }

  // ---- earnings ----
  if (method === 'GET' && path === '/shopkeeper/earnings') {
    const to = query.to ? new Date(`${query.to}T23:59:59`) : new Date();
    const from = query.from ? new Date(`${query.from}T00:00:00`) : new Date(to.getTime() - 6 * 86400000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return fail(400, 'VALIDATION_ERROR', 'Choose a valid date range.');
    const done = myOrders().filter((o) => GROUPS.completed.includes(o.status) && o.completedAt && new Date(o.completedAt) >= from && new Date(o.completedAt) <= to);
    const rate = platformSettings(db).commissionRate; // set by admin (F10)
    const byDay = {};
    done.forEach((o) => {
      const k = dateKey(new Date(o.completedAt));
      byDay[k] = byDay[k] || { date: k, orders: 0, gross: 0, commission: 0, net: 0 };
      const c = Math.round(o.total * rate);
      byDay[k].orders += 1;
      byDay[k].gross += o.total;
      byDay[k].commission += c;
      byDay[k].net += o.total - c;
    });
    const days = Object.values(byDay).sort((a, b) => b.date.localeCompare(a.date));
    const sum = (k) => days.reduce((n, d) => n + d[k], 0);
    return ok({ from: dateKey(from), to: dateKey(to), commissionRate: rate, orders: sum('orders'), gross: sum('gross'), commission: sum('commission'), net: sum('net'), days });
  }

  return null;
}

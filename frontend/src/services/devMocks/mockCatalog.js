// DEV-ONLY fake catalogue / store / search / cart endpoints (docs/API_CONTRACT_DRAFT.md, F4).
// Applies the rules the real backend must apply: each store serves its own radius (capped by the
// admin's maxServiceRadiusMetres) from the request's lat/lng, store-specific price + stock,
// one cart per store (several stores at once), server-side totals.
import { fail, load, ok, save, userFromAuth } from './mockAuth';
import { DEFAULT_SERVICE_RADIUS_M, distanceMetres, effectiveRadius, serves } from './mockGeo';
import { SEED_STORES } from './seedStores';
import { POPULAR_SEARCHES, SEED_BANNERS, SEED_CATEGORIES, SEED_PRODUCTS, buildInventory } from './seedCatalog';
import { devImage } from './devImages';
import { cartsOf } from './mockCarts';

export const INVENTORY = buildInventory();
INVENTORY.forEach((i) => (i.baseQuantity = i.availableQuantity));
const SEED_INVENTORY_IDS = new Set(INVENTORY.map((i) => i.id));

export const PRODUCT = Object.fromEntries(SEED_PRODUCTS.map((p) => [p.id, p]));
export const STORE = Object.fromEntries(SEED_STORES.map((s) => [s.id, s]));
const BASE_PRODUCT = JSON.parse(JSON.stringify(PRODUCT)); // admin edits (db.productEdits) are layered on top
const BASE_STORE = JSON.parse(JSON.stringify(STORE)); // seed values; shop edits are layered on top

/** Platform settings an admin can change (F10). Values here are dev defaults. */
/** Service ranges a store may choose (metres). The admin caps them with maxServiceRadiusMetres. */
export const SERVICE_RANGE_OPTIONS = [100, 200, 300, 400, 500, 750, 1000, 2000, 3000, 5000];

export function platformSettings(db) {
  db.settings = { commissionRate: 0.05, partnerPay: 25, codEnabled: true, maxServiceRadiusMetres: 1000, ...(db.settings || {}) };
  return db.settings;
}

const fmtTime = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const hoursLabelFor = (hours = []) => {
  const open = hours.filter((d) => !d.closed);
  if (!open.length) return 'Closed all week';
  const same = open.every((d) => d.open === open[0].open && d.close === open[0].close);
  return same ? `${fmtTime(open[0].open)} – ${fmtTime(open[0].close)}` : 'Hours vary by day';
};

/**
 * Rebuilds in-memory catalogue state from the persisted mock DB (F4–F7):
 *   stock = seed stock − units sold (db.sold) + shopkeeper adjustments (db.stockAdjust)
 *   price / MRP / active flag overrides (db.productOverrides), shop-created products (db.shopProducts)
 *   store settings edited by shopkeepers (db.storeOverrides).
 */
export function syncCatalog(db) {
  db.sold = db.sold || {};
  db.stockAdjust = db.stockAdjust || {};
  db.productOverrides = db.productOverrides || {};
  db.shopProducts = db.shopProducts || [];
  db.storeOverrides = db.storeOverrides || {};
  db.categoryOverrides = db.categoryOverrides || {};
  db.extraCategories = db.extraCategories || [];
  db.productBlocks = db.productBlocks || {};
  db.productEdits = db.productEdits || {};
  db.extraCategories.forEach((c) => {
    if (!BASE_CATEGORY[c.id]) BASE_CATEGORY[c.id] = { ...c };
  });
  Object.keys(BASE_CATEGORY).forEach((id) => {
    CATEGORY[id] = { ...BASE_CATEGORY[id], ...(db.categoryOverrides[id] || {}) };
  });

  for (let i = INVENTORY.length - 1; i >= 0; i -= 1) if (!SEED_INVENTORY_IDS.has(INVENTORY[i].id)) INVENTORY.splice(i, 1);
  db.shopProducts.forEach((sp) => {
    PRODUCT[sp.product.id] = sp.product;
    INVENTORY.push({ id: sp.id, storeId: sp.storeId, productId: sp.product.id, price: sp.price, baseQuantity: 0, availableQuantity: 0 });
  });
  Object.keys(PRODUCT).forEach((id) => {
    const edit = db.productEdits[id];
    if (BASE_PRODUCT[id]) PRODUCT[id] = { ...BASE_PRODUCT[id], ...(edit || {}) };
    else if (edit) PRODUCT[id] = { ...PRODUCT[id], ...edit };
  });
  INVENTORY.forEach((i) => {
    const o = db.productOverrides[i.id] || {};
    if (i.basePrice === undefined) i.basePrice = i.price;
    i.price = o.price ?? i.basePrice;
    i.mrp = o.mrp; // undefined → product MRP
    i.deleted = Boolean(o.deleted || PRODUCT[i.productId].removed); // removed by the shop or an admin (soft delete: past orders keep their lines)
    i.isActive = o.isActive !== false && !i.deleted;
    i.lowStockThreshold = o.lowStockThreshold ?? 5;
    i.availableQuantity = Math.max(0, i.baseQuantity - (db.sold[i.id] || 0) + (db.stockAdjust[i.id] || 0));
    i.blocked = Boolean(db.productBlocks[i.productId]); // moderated by Apna Mart (F10b)
    i.categoryHidden = CATEGORY[PRODUCT[i.productId]?.categoryId]?.isActive === false;
  });
  // Stores admitted by an admin (F10) join the catalogue like the seed stores.
  (db.extraStores || []).forEach((st) => {
    if (!STORE[st.id]) {
      SEED_STORES.push(st);
      STORE[st.id] = st;
      BASE_STORE[st.id] = JSON.parse(JSON.stringify(st));
    }
  });
  const cap = platformSettings(db).maxServiceRadiusMetres;
  Object.keys(STORE).forEach((id) => {
    const o = db.storeOverrides[id];
    Object.assign(STORE[id], JSON.parse(JSON.stringify(BASE_STORE[id])), o || {});
    STORE[id].hoursLabel = hoursLabelFor(STORE[id].hours);
    // open | closed | temporarily_unavailable. `isOpen` (older field) = availability === 'open'.
    const s = STORE[id];
    s.availability = o?.availability ?? (s.isOpen ? 'open' : 'closed');
    s.isOpen = s.availability === 'open';
    s.isActive = (o?.isActive ?? BASE_STORE[id].isActive) !== false;
    // A suspended shopkeeper's store is not live, whatever its own switches say.
    if (db.users.some((u) => u.storeId === id && u.suspended)) Object.assign(s, { isActive: false, isOpen: false, availability: 'temporarily_unavailable' });
    // Service range: the store's own (approved) radius, capped by the platform maximum.
    s.serviceRadiusMetres = o?.serviceRadiusMetres ?? BASE_STORE[id].serviceRadiusMetres ?? DEFAULT_SERVICE_RADIUS_M;
    s.radiusMetres = effectiveRadius(s, cap);
  });
}

export const OUT_OF_RANGE_MESSAGE = "This store doesn't deliver to your selected location.";
export const NO_STORES_MESSAGE = 'No stores currently serve your selected location. Please try another delivery address.';
/** Active stores whose own service radius covers `at`. */
export const storesServing = (at) => SEED_STORES.filter((s) => s.isActive !== false && serves(s, at));

export const STORE_AVAILABILITY = ['open', 'closed', 'temporarily_unavailable'];

/** Why a store can't take orders right now (null when it can). Same STORE_CLOSED code either way. */
export function closedMessage(s) {
  if (s.isOpen) return null;
  return s.availability === 'temporarily_unavailable' ? 'This store is temporarily unavailable. Please try again later.' : 'This store is closed right now.';
}
export const syncStock = syncCatalog;

/** Items customers can see/buy (shopkeepers can deactivate products). */
export const liveInventory = () => INVENTORY.filter((i) => i.isActive !== false && !i.blocked && !i.categoryHidden);
export const CATEGORY = Object.fromEntries(SEED_CATEGORIES.map((c, i) => [c.id, { ...c, sortOrder: i, isActive: true }]));
const BASE_CATEGORY = JSON.parse(JSON.stringify(CATEGORY));

/** Categories in display order (F10b: admin can rename, hide, reorder, add). `all` includes hidden. */
export function categoryList({ all = false } = {}) {
  return Object.values(CATEGORY)
    .filter((c) => all || c.isActive !== false)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

// ---- products sold in several sizes: each size is its own product, linked by variantGroupId ----
/** The same for every size of one product. */
export const familyOf = (productId) => PRODUCT[productId]?.variantGroupId || productId;
/** The sizes of a product among `list`, in order; empty when there is only one. */
export function sizesOf(productId, list) {
  if (!PRODUCT[productId]?.variantGroupId) return [];
  const sizes = list.filter((i) => familyOf(i.productId) === familyOf(productId)).sort((a, b) => PRODUCT[a.productId].variantPosition - PRODUCT[b.productId].variantPosition);
  return sizes.length > 1 ? sizes : [];
}
const positionOf = (i) => PRODUCT[i.productId].variantPosition || 0;
const shownSize = (a, b) => Number(b.availableQuantity > 0) - Number(a.availableQuantity > 0) || a.price - b.price || positionOf(a) - positionOf(b);
/** One size stands for its product in a list: in stock first, then the cheapest. */
export function onePerProduct(list, better = shownSize) {
  const key = (i) => `${i.storeId}|${familyOf(i.productId)}`;
  const best = new Map();
  list.forEach((i) => {
    if (!best.has(key(i)) || better(i, best.get(key(i))) < 0) best.set(key(i), i);
  });
  return list.filter((i) => best.get(key(i)) === i);
}

const point = (q) => {
  const latitude = Number(q.lat);
  const longitude = Number(q.lng);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
};

export const stockStatus = (qty) => (qty <= 0 ? 'out_of_stock' : qty <= 5 ? 'low_stock' : 'in_stock');

export function storeSummary(s, at) {
  return {
    id: s.id,
    name: s.name,
    logoUrl: devImage(`${s.id}_logo`),
    category: s.category,
    latitude: s.latitude, // the shop's own pin, for the map on "Confirm your location"
    longitude: s.longitude,
    distanceMetres: Math.round(distanceMetres(at, s)),
    serviceRadiusMetres: s.radiusMetres,
    inServiceArea: serves(s, at),
    isOpen: s.isOpen,
    availability: s.availability,
    rating: null,
    ratingCount: null,
    deliveryAvailable: s.delivery.available,
    pickupAvailable: s.pickup.available,
    deliveryEstimate: null,
    tags: [],
  };
}

function storeDetails(s, at) {
  const catIds = [...new Set(liveInventory().filter((i) => i.storeId === s.id).map((i) => PRODUCT[i.productId].categoryId))];
  return {
    ...storeSummary(s, at),
    coverUrl: devImage(`${s.id}_cover`),
    address: s.address,
    hours: s.hours,
    hoursLabel: s.hoursLabel,
    minOrderAmount: s.minOrderAmount,
    delivery: s.delivery,
    pickup: s.pickup,
    categories: categoryList().filter((c) => catIds.includes(c.id)).map(({ id, name }) => ({ id, name })),
  };
}

export function storeProduct(inv) {
  const p = PRODUCT[inv.productId];
  return {
    id: inv.id,
    productId: p.id,
    storeId: inv.storeId,
    storeName: STORE[inv.storeId].name,
    name: p.name,
    brand: p.brand,
    unitLabel: p.unitLabel,
    description: p.description,
    imageUrl: p.imageUrl || devImage(p.id),
    images: p.imageUrl || devImage(p.id) ? [p.imageUrl || devImage(p.id)] : [],
    categoryId: p.categoryId,
    price: inv.price,
    mrp: inv.mrp ?? p.mrp,
    stockStatus: stockStatus(inv.availableQuantity),
    availableQuantity: inv.availableQuantity,
    maxPerOrder: 10,
    variants: sizesOf(inv.productId, liveInventory()).map((i) => ({
      id: i.id,
      productId: i.productId,
      unitLabel: PRODUCT[i.productId].unitLabel,
      price: i.price,
      mrp: i.mrp ?? PRODUCT[i.productId].mrp,
      stockStatus: stockStatus(i.availableQuantity),
      availableQuantity: i.availableQuantity,
    })),
  };
}

// Only active stores (admin can deactivate one) whose service radius covers the point serve customers.
const inRange = storesServing;
/** Store lookup for customer endpoints: deactivated stores behave as not found. */
const liveStore = (id) => (STORE[id] && STORE[id].isActive !== false ? STORE[id] : null);
const truthy = (v) => v === true || v === 'true' || v === '1';

function paginate(list, q) {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(q.pageSize) || 20));
  const items = list.slice((page - 1) * pageSize, page * pageSize);
  return { items, page, pageSize, total: list.length, hasMore: page * pageSize < list.length };
}

function nearbyStores(at, q) {
  let list = inRange(at);
  if (q.categoryId) list = list.filter((s) => liveInventory().some((i) => i.storeId === s.id && PRODUCT[i.productId].categoryId === q.categoryId));
  if (truthy(q.openNow)) list = list.filter((s) => s.isOpen);
  if (truthy(q.delivery)) list = list.filter((s) => s.delivery.available);
  if (truthy(q.pickup)) list = list.filter((s) => s.pickup.available);
  return list.map((s) => storeSummary(s, at)).sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || a.distanceMetres - b.distanceMetres);
}

const matches = (text, q) => text.toLowerCase().includes(q.toLowerCase());

// ---- cart ----
const EMPTY_CART = { id: null, store: null, fulfilment: null, items: [], itemCount: 0, subtotal: 0 };

export function presentCart(raw) {
  if (!raw || !raw.items.length) return { ...EMPTY_CART };
  const items = raw.items.map((it) => {
    const inv = INVENTORY.find((i) => i.storeId === raw.storeId && i.productId === it.productId);
    const p = PRODUCT[it.productId];
    return {
      productId: p.id,
      storeProductId: inv.id,
      name: p.name,
      unitLabel: p.unitLabel,
      imageUrl: devImage(p.id),
      price: inv.price,
      quantity: it.quantity,
      lineTotal: inv.price * it.quantity,
      // A deactivated product stays visible in the cart but can't be ordered.
      availableQuantity: inv.isActive === false ? 0 : inv.availableQuantity,
      stockStatus: inv.isActive === false ? 'out_of_stock' : stockStatus(inv.availableQuantity),
    };
  });
  return {
    id: raw.id,
    store: { id: raw.storeId, name: STORE[raw.storeId].name, logoUrl: devImage(`${raw.storeId}_logo`), isOpen: STORE[raw.storeId].isOpen, availability: STORE[raw.storeId].availability },
    fulfilment: raw.fulfilment,
    items,
    itemCount: items.reduce((n, i) => n + i.quantity, 0),
    subtotal: items.reduce((n, i) => n + i.lineTotal, 0),
  };
}

/** Every shop's cart plus totals for the badge. `subtotal` is never charged as one amount. */
export function presentCarts(carts = {}) {
  const shops = Object.values(carts).map(presentCart).filter((c) => c.items.length);
  return {
    shops,
    shopCount: shops.length,
    itemCount: shops.reduce((n, c) => n + c.itemCount, 0),
    subtotal: shops.reduce((n, c) => n + c.subtotal, 0),
  };
}

export function checkQuantity(inv, quantity) {
  if (inv.availableQuantity <= 0) return fail(409, 'OUT_OF_STOCK', 'This item is out of stock.');
  if (quantity > Math.min(inv.availableQuantity, 10)) {
    return fail(409, 'QUANTITY_UNAVAILABLE', `Only ${Math.min(inv.availableQuantity, 10)} available.`, { details: { availableQuantity: Math.min(inv.availableQuantity, 10) } });
  }
  return null;
}

/** The admin's banner list (db.banners), in display order; starts as the sample banners. */
export function homeBanners(db) {
  db.banners = db.banners || SEED_BANNERS.map((b) => ({ ...b, isActive: true }));
  return db.banners;
}

export async function handleCatalog(method, path, { body = {}, query = {}, headers = {} }) {
  const isCatalog = /^\/(home|categories|stores|search|cart)(\/|$)/.test(path);
  if (!isCatalog) return null;
  const db = await load();
  syncCatalog(db);
  const at = point(query);

  const categories = () => categoryList().map(({ sortOrder: _s, isActive: _a, ...c }) => ({ ...c, imageUrl: devImage(c.id) }));
  const now = Date.now();
  // Live banners whose link leads somewhere this customer can go.
  const banners = () =>
    homeBanners(db)
      .filter((b) => b.isActive !== false && !(b.startsAt && Date.parse(b.startsAt) > now) && !(b.endsAt && Date.parse(b.endsAt) <= now))
      .filter((b) => !b.target || (b.target.type === 'store' ? storesServing(at).some((s) => s.id === b.target.id) : CATEGORY[b.target.id]?.isActive !== false))
      .map((b) => ({ id: b.id, title: b.title, subtitle: b.subtitle || '', promoLabel: b.promoLabel || null, imageUrl: b.imageUrl || devImage(b.id), tone: b.tone, target: b.target || null }));

  if (method === 'GET' && path === '/categories') return ok(categories());

  if (method === 'GET' && path === '/home') {
    if (!at) return fail(400, 'VALIDATION_ERROR', 'lat and lng are required.');
    const stores = nearbyStores(at, {});
    const ids = new Set(stores.filter((s) => s.isOpen).map((s) => s.id));
    const popular = liveInventory().filter((i) => ids.has(i.storeId) && i.availableQuantity > 0)
      .sort((a, b) => b.availableQuantity - a.availableQuantity)
      .filter((i, idx, arr) => arr.findIndex((x) => familyOf(x.productId) === familyOf(i.productId)) === idx)
      .slice(0, 10)
      .map(storeProduct);
    // Top deals of the last 5 days (contract). The mock has no price history, so it ranks the
    // current discounts at open in-range stores; a real backend applies the 5-day window.
    const off = (sp) => (sp.mrp > sp.price ? (sp.mrp - sp.price) / sp.mrp : 0);
    const topDeals = liveInventory().filter((i) => ids.has(i.storeId) && i.availableQuantity > 0)
      .map(storeProduct)
      .filter((sp) => off(sp) > 0)
      .sort((a, b) => off(b) - off(a))
      .filter((sp, idx, arr) => arr.findIndex((x) => familyOf(x.productId) === familyOf(sp.productId)) === idx)
      .slice(0, 5);
    return ok({
      banners: stores.length ? banners() : [],
      categories: categories(),
      nearbyStores: stores.slice(0, 10),
      popularProducts: popular,
      topDeals,
      serviceable: stores.length > 0,
      message: stores.length ? null : NO_STORES_MESSAGE,
    });
  }

  if (method === 'GET' && path === '/stores/nearby') {
    if (!at) return fail(400, 'VALIDATION_ERROR', 'lat and lng are required.');
    return ok(paginate(nearbyStores(at, query), query));
  }

  const one = /^\/stores\/([^/]+)\/products\/([^/]+)$/.exec(path);
  if (method === 'GET' && one) {
    const s = liveStore(decodeURIComponent(one[1]));
    if (!s) return fail(404, 'STORE_NOT_FOUND', 'Store not found.');
    if (!at) return fail(400, 'VALIDATION_ERROR', 'lat and lng are required.');
    if (!serves(s, at)) return fail(403, 'STORE_OUT_OF_RANGE', OUT_OF_RANGE_MESSAGE, { details: { distanceMetres: Math.round(distanceMetres(at, s)), serviceRadiusMetres: s.radiusMetres } });
    const inv = liveInventory().find((i) => i.storeId === s.id && i.productId === decodeURIComponent(one[2]));
    return inv ? ok(storeProduct(inv)) : fail(404, 'NOT_FOUND', 'Product not available in this store.');
  }

  let m = /^\/stores\/([^/]+)(\/products)?$/.exec(path);
  if (method === 'GET' && m) {
    const s = liveStore(decodeURIComponent(m[1]));
    if (!s) return fail(404, 'STORE_NOT_FOUND', 'Store not found.');
    if (!at) return fail(400, 'VALIDATION_ERROR', 'lat and lng are required.');
    if (!serves(s, at)) return fail(403, 'STORE_OUT_OF_RANGE', OUT_OF_RANGE_MESSAGE, { details: { distanceMetres: Math.round(distanceMetres(at, s)), serviceRadiusMetres: s.radiusMetres } });
    if (!m[2]) return ok(storeDetails(s, at));
    let list = liveInventory().filter((i) => i.storeId === s.id);
    if (query.categoryId) list = list.filter((i) => PRODUCT[i.productId].categoryId === query.categoryId);
    if (query.q) list = list.filter((i) => matches(`${PRODUCT[i.productId].name} ${PRODUCT[i.productId].brand || ''}`, query.q));
    if (truthy(query.inStock)) list = list.filter((i) => i.availableQuantity > 0);
    list = onePerProduct(list);
    const inStockFirst = (a, b) => Number(b.availableQuantity > 0) - Number(a.availableQuantity > 0);
    if (query.sort === 'price_asc') list = list.sort((a, b) => inStockFirst(a, b) || a.price - b.price);
    else if (query.sort === 'price_desc') list = list.sort((a, b) => inStockFirst(a, b) || b.price - a.price);
    else list = list.sort(inStockFirst);
    return ok(paginate(list.map(storeProduct), query));
  }

  if (method === 'GET' && path === '/search/popular') return ok(POPULAR_SEARCHES);

  if (method === 'GET' && path === '/search') {
    if (!at) return fail(400, 'VALIDATION_ERROR', 'lat and lng are required.');
    const q = String(query.q || '').trim();
    if (q.length < 2) return ok(paginate([], query));
    const stores = inRange(at);
    if (query.type === 'stores') {
      const list = stores
        .filter((s) => matches(`${s.name} ${s.category}`, q) || liveInventory().some((i) => i.storeId === s.id && matches(PRODUCT[i.productId].name, q)))
        .map((s) => storeSummary(s, at))
        .sort((a, b) => a.distanceMetres - b.distanceMetres);
      return ok(paginate(list, query));
    }
    const ids = new Set(stores.filter((s) => s.isOpen).map((s) => s.id));
    let list = liveInventory().filter((i) => ids.has(i.storeId) && matches(`${PRODUCT[i.productId].name} ${PRODUCT[i.productId].brand || ''} ${CATEGORY[PRODUCT[i.productId].categoryId].name}`, q));
    if (truthy(query.inStock)) list = list.filter((i) => i.availableQuantity > 0);
    let items = onePerProduct(list).map((i) => ({ ...storeProduct(i), distanceMetres: Math.round(distanceMetres(at, STORE[i.storeId])) }));
    if (query.sort === 'price_asc') items = items.sort((a, b) => a.price - b.price);
    else if (query.sort === 'price_desc') items = items.sort((a, b) => b.price - a.price);
    else if (query.sort === 'distance') items = items.sort((a, b) => a.distanceMetres - b.distanceMetres);
    return ok(paginate(items, query));
  }

  // ---- carts (auth required): one per shop ----
  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  const carts = cartsOf(db, user.id);

  if (method === 'GET' && path === '/cart') return ok(presentCarts(carts));

  if (method === 'DELETE' && path === '/cart') {
    delete db.carts[user.id];
    await save();
    return ok(presentCarts({}));
  }

  if (method === 'POST' && path === '/cart/items') {
    const s = liveStore(body.storeId);
    const inv = s && liveInventory().find((i) => i.storeId === s.id && i.productId === body.productId);
    if (!inv) return fail(404, 'NOT_FOUND', 'Product not available in this store.');
    if (at && !serves(s, at)) return fail(403, 'STORE_OUT_OF_RANGE', OUT_OF_RANGE_MESSAGE, { details: { distanceMetres: Math.round(distanceMetres(at, s)), serviceRadiusMetres: s.radiusMetres } });
    if (!s.isOpen) return fail(409, 'STORE_CLOSED', closedMessage(s), { details: { availability: s.availability } });
    const cart = carts[s.id] || { id: `cart_${user.id}_${s.id}`, storeId: s.id, fulfilment: s[body.fulfilment]?.available ? body.fulfilment : s.delivery.available ? 'delivery' : 'pickup', items: [] };
    const existing = cart.items.find((i) => i.productId === body.productId);
    const quantity = (existing?.quantity || 0) + Math.max(1, Number(body.quantity) || 1);
    const bad = checkQuantity(inv, quantity);
    if (bad) return bad;
    if (existing) existing.quantity = quantity;
    else cart.items.push({ productId: body.productId, quantity });
    carts[s.id] = cart;
    await save();
    return ok(presentCarts(carts));
  }

  m = /^\/cart\/stores\/([^/]+)(?:\/items\/([^/]+))?$/.exec(path);
  if (!m) return null;
  const storeId = decodeURIComponent(m[1]);
  const raw = carts[storeId];

  if (method === 'DELETE' && !m[2]) {
    delete carts[storeId];
    await save();
    return ok(presentCarts(carts));
  }

  if (method === 'PATCH' && !m[2]) {
    if (!raw) return fail(404, 'NOT_FOUND', 'You have no cart for this store.');
    if (!['delivery', 'pickup'].includes(body.fulfilment) || !STORE[storeId][body.fulfilment].available) {
      return fail(400, 'VALIDATION_ERROR', 'This store does not offer that option.');
    }
    raw.fulfilment = body.fulfilment;
    await save();
    return ok(presentCarts(carts));
  }

  if (method === 'PATCH' && m[2]) {
    const item = raw?.items.find((i) => i.productId === decodeURIComponent(m[2]));
    if (!item) return fail(404, 'NOT_FOUND', 'Item not in cart.');
    const quantity = Math.max(0, Number(body.quantity) || 0);
    if (quantity === 0) raw.items = raw.items.filter((i) => i !== item);
    else {
      const bad = checkQuantity(INVENTORY.find((i) => i.storeId === storeId && i.productId === item.productId), quantity);
      if (bad) return bad;
      item.quantity = quantity;
    }
    if (!raw.items.length) delete carts[storeId];
    await save();
    return ok(presentCarts(carts));
  }

  return null;
}

// Customer catalogue: /home, /categories, /stores, /search and /cart.
// Only live stores (active store + active owner) whose own radius covers the customer's point are served.
import { fail, json, like, ok, paged, paging, params, queryPoint, round2, text, truthy } from './lib.js';
import { requireUser } from './session.js';

export const SERVICE_RANGE_OPTIONS = [100, 200, 300, 400, 500, 750, 1000, 2000, 3000, 5000];
export const OUT_OF_RANGE_MESSAGE = "This store doesn't deliver to your selected location.";
export const NO_STORES_MESSAGE = 'No stores currently serve your selected location. Please try another delivery address.';
export const MAX_PER_ORDER = 10;
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const needPoint = () => fail(400, 'VALIDATION_ERROR', 'lat and lng are required.');
const productUnavailable = () => fail(404, 'NOT_FOUND', 'Product not available in this store.');

// ---------------------------------------------------------------- stores
export const isOpen = (s) => s.is_live && s.availability === 'open';
export const availability = (s) => (s.is_live ? s.availability : 'temporarily_unavailable');
/** Why a store can't take orders right now (null when it can). */
export function closedMessage(s) {
  if (isOpen(s)) return null;
  return availability(s) === 'temporarily_unavailable' ? 'This store is temporarily unavailable. Please try again later.' : 'This store is closed right now.';
}
export const inArea = (s) => s.distance <= s.radius_metres;
export const outOfRange = (s) => fail(403, 'STORE_OUT_OF_RANGE', OUT_OF_RANGE_MESSAGE, { details: { distanceMetres: Math.round(s.distance), serviceRadiusMetres: s.radius_metres } });

/** One store with its distance from `at` (null without a point). Includes stores that are not live. */
export const loadStore = (db, id, at = null) =>
  db.one(`select s.*, ${at ? 'app.distance_m($2::float8, $3::float8, s.latitude, s.longitude)' : 'null::float8'} as distance from app.store_status s where s.id = $1`, at ? [id, at.latitude, at.longitude] : [id]);

/**
 * SQL for "live stores that serve this point". The latitude/longitude box uses the position index and
 * is a little larger than the biggest allowed radius (5 km); the exact distance decides.
 */
export function servingStores(p, at) {
  const lat = p.add(at.latitude);
  const lng = p.add(at.longitude);
  const box = 0.05;
  const lngBox = box / Math.max(0.1, Math.cos((at.latitude * Math.PI) / 180));
  return `select s.*, app.distance_m(${lat}::float8, ${lng}::float8, s.latitude, s.longitude) as distance from app.store_status s
    where s.is_live and s.latitude between ${lat}::float8 - ${box} and ${lat}::float8 + ${box}
      and s.longitude between ${lng}::float8 - ${lngBox} and ${lng}::float8 + ${lngBox}
      and app.distance_m(${lat}::float8, ${lng}::float8, s.latitude, s.longitude) <= s.radius_metres`;
}

export const storeSummary = (s) => ({
  id: s.id,
  name: s.name,
  logoUrl: s.logo_url,
  category: s.category,
  latitude: s.latitude,
  longitude: s.longitude,
  distanceMetres: s.distance == null ? null : Math.round(s.distance),
  serviceRadiusMetres: s.radius_metres,
  inServiceArea: s.distance == null ? null : inArea(s),
  isOpen: isOpen(s),
  availability: availability(s),
  rating: s.rating ?? null,
  ratingCount: s.rating == null ? null : s.rating_count,
  deliveryAvailable: s.delivery_available,
  pickupAvailable: s.pickup_available,
  deliveryEstimate: null,
  tags: [],
});

const feeLabel = (fee) => (Number(fee) > 0 ? `₹${Number(fee)} delivery fee` : 'Free delivery');
export const deliveryOption = (s) => ({ available: s.delivery_available, fee: s.delivery_fee, feeLabel: s.delivery_available ? feeLabel(s.delivery_fee) : null, description: s.delivery_description });
export const pickupOption = (s) => ({ available: s.pickup_available, fee: 0, instructions: s.pickup_instructions });

const clock = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export function hoursLabel(hours = []) {
  const open = hours.filter((d) => !d.closed);
  if (!open.length) return 'Closed all week';
  return open.every((d) => d.open === open[0].open && d.close === open[0].close) ? `${clock(open[0].open)} – ${clock(open[0].close)}` : 'Hours vary by day';
}

// ---------------------------------------------------------------- products
/** Columns of app.listings with numbers as numbers. `l` = listings, `s` = stores (for the name). */
export const LISTING = `l.id, l.store_id, l.product_id, l.price::float8 as price, l.mrp::float8 as mrp, l.stock, l.low_stock_threshold, l.is_active,
  l.name, l.brand, l.unit_label, l.description, l.subcategory, l.image_url, l.category_id, l.category_name, l.is_custom, l.is_blocked, l.is_sellable, l.variant_group_id, s.name as store_name`;
export const stockStatus = (qty) => (qty <= 0 ? 'out_of_stock' : qty <= 5 ? 'low_stock' : 'in_stock');

/** Gives every row the sizes of its product (`sizes`); empty when it is sold in one size only. */
export async function withSizes(db, rows, { sellable = true } = {}) {
  const groups = [...new Set(rows.map((r) => r.variant_group_id).filter(Boolean))];
  if (!groups.length) return rows;
  const all = await db.q(
    `select ${LISTING} from app.listings l join app.stores s on s.id = l.store_id
     where l.variant_group_id in (select jsonb_array_elements_text($1::text::jsonb)) and ${sellable ? 'l.is_sellable' : 'not l.is_removed'} order by l.variant_position, l.id`,
    [json(groups)]
  );
  return rows.map((r) => {
    const sizes = r.variant_group_id ? all.filter((x) => x.variant_group_id === r.variant_group_id) : [];
    return { ...r, sizes: sizes.length > 1 ? sizes : [] };
  });
}
const withSize = async (db, row) => (await withSizes(db, [row]))[0];

export const storeProduct = (l) => ({
  id: l.id,
  productId: l.product_id,
  storeId: l.store_id,
  storeName: l.store_name,
  name: l.name,
  brand: l.brand,
  unitLabel: l.unit_label,
  description: l.description,
  imageUrl: l.image_url,
  images: l.image_url ? [l.image_url] : [],
  categoryId: l.category_id,
  price: l.price,
  mrp: l.mrp,
  stockStatus: stockStatus(l.stock),
  availableQuantity: l.stock,
  maxPerOrder: MAX_PER_ORDER,
  // Sizes the customer can choose from, this one included. Cart and orders use the size's own productId.
  variants: (l.sizes || []).map((v) => ({ id: v.id, productId: v.product_id, unitLabel: v.unit_label, price: v.price, mrp: v.mrp, stockStatus: stockStatus(v.stock), availableQuantity: v.stock })),
});
const loadListing = (db, storeId, productId) =>
  db.one(`select ${LISTING} from app.listings l join app.stores s on s.id = l.store_id where l.store_id = $1 and l.product_id = $2 and l.is_sellable`, [storeId, text(productId)]);

export function checkQuantity(stock, quantity) {
  if (stock <= 0) return fail(409, 'OUT_OF_STOCK', 'This item is out of stock.');
  const most = Math.min(stock, MAX_PER_ORDER);
  return quantity > most ? fail(409, 'QUANTITY_UNAVAILABLE', `Only ${most} available.`, { details: { availableQuantity: most } }) : null;
}

const categories = async (db) =>
  (await db.q('select id, slug, name, image_url, is_new from app.categories where is_active order by sort_order, id')).map((c) => ({ id: c.id, slug: c.slug, name: c.name, imageUrl: c.image_url, isNew: c.is_new }));

// ---------------------------------------------------------------- home
/** Banners an admin has switched on, inside their dates, whose link works for this customer. */
async function homeBanners(db, storeIds) {
  const rows = await db.q(
    `select b.* from app.banners b
     where b.is_active and (b.starts_at is null or b.starts_at <= now()) and (b.ends_at is null or b.ends_at > now())
       and (b.target_type = 'none'
         or (b.target_type = 'category' and exists (select 1 from app.categories c where c.id = b.target_id and c.is_active))
         or (b.target_type = 'store' and b.target_id in (select jsonb_array_elements_text($1::text::jsonb))))
     order by b.sort_order, b.created_at limit 10`,
    [json(storeIds)]
  );
  return rows.map((b) => ({
    id: b.id,
    title: b.title,
    subtitle: b.description,
    promoLabel: b.promo_label,
    imageUrl: b.image_url,
    tone: b.tone,
    target: b.target_type === 'none' ? null : { type: b.target_type, id: b.target_id },
  }));
}

async function home(db, at) {
  const p = params();
  const stores = await db.q(`select x.* from (${servingStores(p, at)}) x order by (x.availability = 'open') desc, x.distance`, p.values);
  const open = json(stores.filter(isOpen).map((s) => s.id));
  // Best offer per product among open stores nearby.
  const productList = (bestFirst, where, limit) =>
    db.q(
      `select * from (
         select distinct on (l.family_id) ${LISTING} from app.listings l join app.stores s on s.id = l.store_id
         where l.store_id in (select jsonb_array_elements_text($1::text::jsonb)) and l.is_sellable and l.stock > 0 ${where}
         order by l.family_id, ${bestFirst('l')}, l.variant_position
       ) x order by ${bestFirst('x')}, x.product_id limit ${limit}`,
      [open]
    );
  const popular = await productList((t) => `${t}.stock desc`, '', 10);
  // Today's biggest discounts (there is no price history yet to rank the last 5 days).
  const deals = await productList((t) => `(${t}.mrp - ${t}.price) / ${t}.mrp desc`, 'and l.mrp > l.price', 5);
  return ok({
    banners: stores.length ? await homeBanners(db, stores.map((s) => s.id)) : [],
    categories: await categories(db),
    nearbyStores: stores.slice(0, 10).map(storeSummary),
    popularProducts: (await withSizes(db, popular)).map(storeProduct),
    topDeals: (await withSizes(db, deals)).map(storeProduct),
    serviceable: stores.length > 0,
    message: stores.length ? null : NO_STORES_MESSAGE,
  });
}

// ---------------------------------------------------------------- lists and search
async function nearby(db, at, query) {
  const p = params();
  const page = paging(query);
  const base = servingStores(p, at);
  const where = [];
  if (query.categoryId) where.push(`exists (select 1 from app.listings l where l.store_id = x.id and l.is_sellable and l.category_id = ${p.add(query.categoryId)})`);
  if (truthy(query.openNow)) where.push("x.availability = 'open'");
  if (truthy(query.delivery)) where.push('x.delivery_available');
  if (truthy(query.pickup)) where.push('x.pickup_available');
  const rows = await db.q(
    `select x.*, count(*) over () as total from (${base}) x ${where.length ? `where ${where.join(' and ')}` : ''}
     order by (x.availability = 'open') desc, x.distance, x.id limit ${page.pageSize} offset ${page.offset}`,
    p.values
  );
  return ok(paged(rows, page, storeSummary));
}

/** One size stands for its product in a list: in stock first, then the cheapest. */
const SHOWN_SIZE = '(l.stock > 0) desc, l.price, l.variant_position, l.id';

async function storeProducts(db, storeId, query) {
  const p = params(storeId);
  const page = paging(query);
  const where = ['l.store_id = $1', 'l.is_sellable'];
  if (query.categoryId) where.push(`l.category_id = ${p.add(query.categoryId)}`);
  if (query.q) where.push(`(l.name || ' ' || coalesce(l.brand, '')) ilike ${p.add(like(text(query.q).slice(0, 60)))}`);
  if (truthy(query.inStock)) where.push('l.stock > 0');
  const sort = { price_asc: 'x.price, ', price_desc: 'x.price desc, ' }[query.sort] || '';
  const rows = await db.q(
    `select x.*, count(*) over () as total from (
       select distinct on (l.family_id) ${LISTING}, l.category_order, l.created_at from app.listings l join app.stores s on s.id = l.store_id
       where ${where.join(' and ')} order by l.family_id, ${SHOWN_SIZE}
     ) x order by (x.stock > 0) desc, ${sort} x.category_order, x.created_at, x.id limit ${page.pageSize} offset ${page.offset}`,
    p.values
  );
  return ok(paged(await withSizes(db, rows), page, storeProduct));
}

async function search(db, at, query) {
  const page = paging(query);
  const q = text(query.q).slice(0, 60);
  if (q.length < 2) return ok(paged([], page));
  const p = params();
  const base = servingStores(p, at);
  const term = p.add(like(q));
  if (query.type === 'stores') {
    const rows = await db.q(
      `select x.*, count(*) over () as total from (${base}) x
       where (x.name || ' ' || x.category) ilike ${term} or exists (select 1 from app.listings l where l.store_id = x.id and l.is_sellable and l.name ilike ${term})
       order by x.distance, x.id limit ${page.pageSize} offset ${page.offset}`,
      p.values
    );
    return ok(paged(rows, page, storeSummary));
  }
  const sort = { price_asc: 'x.price, ', price_desc: 'x.price desc, ', distance: 'x.distance, ' }[query.sort] || '';
  const rows = await db.q(
    `select x.*, count(*) over () as total from (
       select distinct on (l.store_id, l.family_id) ${LISTING}, s.distance, l.category_order from app.listings l join (${base}) s on s.id = l.store_id
       where s.availability = 'open' and l.is_sellable and (l.name || ' ' || coalesce(l.brand, '') || ' ' || l.category_name) ilike ${term} ${truthy(query.inStock) ? 'and l.stock > 0' : ''}
       order by l.store_id, l.family_id, ${SHOWN_SIZE}
     ) x order by ${sort} x.distance, x.category_order, x.id limit ${page.pageSize} offset ${page.offset}`,
    p.values
  );
  return ok(paged(await withSizes(db, rows), page, (l) => ({ ...storeProduct(l), distanceMetres: Math.round(l.distance) })));
}

/** What people actually buy (last 90 days), topped up with the most widely stocked products. */
async function popularSearches(db) {
  const rows = await db.q(
    `select lower(trim(regexp_replace(p.name, '\\s*\\(.*\\)', ''))) as term from app.products p
     left join (select i.product_id, sum(i.quantity) as sold from app.order_items i join app.orders o on o.id = i.order_id
                where o.placed_at > now() - interval '90 days' and not o.unpaid and o.status not in ('cancelled', 'rejected') group by i.product_id) t on t.product_id = p.id
     left join (select product_id, count(*) as stores from app.listings where is_sellable and stock > 0 group by product_id) a on a.product_id = p.id
     where p.deleted_at is null and p.blocked_at is null and a.stores > 0
     order by coalesce(t.sold, 0) desc, a.stores desc, length(p.name), p.name limit 12`
  );
  return ok([...new Set(rows.map((r) => r.term))].slice(0, 6));
}

// ---------------------------------------------------------------- carts (one per shop)
/** Every shop's cart plus totals for the badge. `subtotal` is never charged as one amount. */
export async function presentCarts(db, userId, onlyStoreId = null) {
  const rows = await db.q(
    `select ${LISTING}, c.fulfilment, i.quantity, s.logo_url, s.availability, s.is_live
     from app.carts c join app.store_status s on s.id = c.store_id
     join app.cart_items i on i.user_id = c.user_id and i.store_id = c.store_id
     join app.listings l on l.id = i.store_product_id
     where c.user_id = $1 and ($2::text is null or c.store_id = $2) order by c.seq, i.seq`,
    [userId, onlyStoreId]
  );
  const shops = new Map();
  rows.forEach((r) => {
    if (!shops.has(r.store_id)) {
      shops.set(r.store_id, {
        id: `cart_${userId}_${r.store_id}`,
        store: { id: r.store_id, name: r.store_name, logoUrl: r.logo_url, isOpen: isOpen(r), availability: availability(r) },
        fulfilment: r.fulfilment,
        items: [],
        itemCount: 0,
        subtotal: 0,
      });
    }
    const cart = shops.get(r.store_id);
    const stock = r.is_sellable ? r.stock : 0; // a hidden product stays visible in the cart but can't be ordered
    cart.items.push({
      productId: r.product_id,
      storeProductId: r.id,
      name: r.name,
      unitLabel: r.unit_label,
      imageUrl: r.image_url,
      price: r.price,
      quantity: r.quantity,
      lineTotal: round2(r.price * r.quantity),
      availableQuantity: stock,
      stockStatus: stockStatus(stock),
    });
    cart.itemCount += r.quantity;
    cart.subtotal = round2(cart.subtotal + r.price * r.quantity);
  });
  const list = [...shops.values()];
  return { shops: list, shopCount: list.length, itemCount: list.reduce((n, c) => n + c.itemCount, 0), subtotal: round2(list.reduce((n, c) => n + c.subtotal, 0)) };
}

/** Opens the customer's cart for a shop if there is none yet. */
export const openCart = (db, userId, s, wanted) => {
  const offered = { delivery: s.delivery_available, pickup: s.pickup_available };
  return db.q('insert into app.carts (user_id, store_id, fulfilment) values ($1, $2, $3) on conflict do nothing', [userId, s.id, offered[wanted] ? wanted : s.delivery_available ? 'delivery' : 'pickup']);
};
export const setCartItem = (db, userId, storeId, storeProductId, quantity) =>
  db.q(
    `insert into app.cart_items (user_id, store_id, store_product_id, quantity) values ($1, $2, $3, $4)
     on conflict (user_id, store_id, store_product_id) do update set quantity = excluded.quantity`,
    [userId, storeId, storeProductId, quantity]
  );

async function handleCart(c, at) {
  const { db, method, path, body } = c;
  const user = await requireUser(c);
  const carts = async () => ok(await presentCarts(db, user.id));

  if (method === 'GET' && path === '/cart') return carts();
  if (method === 'DELETE' && path === '/cart') {
    await db.q('delete from app.carts where user_id = $1', [user.id]);
    return carts();
  }
  if (method === 'POST' && path === '/cart/items') {
    const s = await loadStore(db, text(body.storeId), at);
    const listing = s?.is_live ? await loadListing(db, s.id, body.productId) : null;
    if (!listing) return productUnavailable();
    if (at && !inArea(s)) return outOfRange(s);
    if (!isOpen(s)) return fail(409, 'STORE_CLOSED', closedMessage(s), { details: { availability: s.availability } });
    const existing = await db.one('select quantity from app.cart_items where user_id = $1 and store_product_id = $2 for update', [user.id, listing.id]);
    const quantity = (existing?.quantity || 0) + Math.max(1, Math.floor(Number(body.quantity)) || 1);
    const bad = checkQuantity(listing.stock, quantity);
    if (bad) return bad;
    await openCart(db, user.id, s, body.fulfilment);
    await setCartItem(db, user.id, s.id, listing.id, quantity);
    return carts();
  }

  const m = /^\/cart\/stores\/([^/]+)(?:\/items\/([^/]+))?$/.exec(path);
  if (!m) return null;
  const key = [user.id, decodeURIComponent(m[1])];

  if (method === 'DELETE' && !m[2]) {
    await db.q('delete from app.carts where user_id = $1 and store_id = $2', key);
    return carts();
  }
  if (method === 'PATCH' && !m[2]) {
    const s = await db.one('select s.* from app.carts c join app.stores s on s.id = c.store_id where c.user_id = $1 and c.store_id = $2', key);
    if (!s) return fail(404, 'NOT_FOUND', 'You have no cart for this store.');
    if (!{ delivery: s.delivery_available, pickup: s.pickup_available }[body.fulfilment]) return fail(400, 'VALIDATION_ERROR', 'This store does not offer that option.');
    await db.q('update app.carts set fulfilment = $3 where user_id = $1 and store_id = $2', [...key, body.fulfilment]);
    return carts();
  }
  if (method === 'PATCH' && m[2]) {
    const item = await db.one(
      `select i.store_product_id, l.stock, l.is_sellable from app.cart_items i join app.listings l on l.id = i.store_product_id
       where i.user_id = $1 and i.store_id = $2 and l.product_id = $3`,
      [...key, decodeURIComponent(m[2])]
    );
    if (!item) return fail(404, 'NOT_FOUND', 'Item not in cart.');
    const quantity = Math.max(0, Math.floor(Number(body.quantity)) || 0);
    if (quantity === 0) {
      await db.q('delete from app.cart_items where user_id = $1 and store_id = $2 and store_product_id = $3', [...key, item.store_product_id]);
      await db.q('delete from app.carts c where c.user_id = $1 and c.store_id = $2 and not exists (select 1 from app.cart_items i where i.user_id = c.user_id and i.store_id = c.store_id)', key);
    } else {
      const bad = checkQuantity(item.is_sellable ? item.stock : 0, quantity);
      if (bad) return bad;
      await setCartItem(db, ...key, item.store_product_id, quantity);
    }
    return carts();
  }
  return null;
}

// ---------------------------------------------------------------- routes
export async function handleCatalog(c) {
  const { db, method, path, query } = c;
  if (!/^\/(home|categories|stores|search|cart)(\/|$)/.test(path)) return null;
  const at = queryPoint(query);
  if (path.startsWith('/cart')) return handleCart(c, at);
  if (method !== 'GET') return null;

  if (path === '/categories') return ok(await categories(db));
  if (path === '/search/popular') return popularSearches(db);
  if (path === '/home') return at ? home(db, at) : needPoint();
  if (path === '/stores/nearby') return at ? nearby(db, at, query) : needPoint();
  if (path === '/search') return at ? search(db, at, query) : needPoint();

  const m = /^\/stores\/([^/]+)(\/products(?:\/([^/]+))?)?$/.exec(path);
  if (!m) return null;
  const s = await loadStore(db, decodeURIComponent(m[1]), at);
  if (!s?.is_live) return fail(404, 'STORE_NOT_FOUND', 'Store not found.');
  if (!at) return needPoint();
  if (!inArea(s)) return outOfRange(s);
  if (m[3]) {
    const listing = await loadListing(db, s.id, decodeURIComponent(m[3]));
    return listing ? ok(storeProduct(await withSize(db, listing))) : productUnavailable();
  }
  if (m[2]) return storeProducts(db, s.id, query);
  return ok({
    ...storeSummary(s),
    coverUrl: s.cover_url,
    address: s.address,
    hours: s.hours,
    hoursLabel: hoursLabel(s.hours),
    minOrderAmount: s.min_order_amount,
    delivery: deliveryOption(s),
    pickup: pickupOption(s),
    categories: await db.q('select c.id, c.name from app.categories c where exists (select 1 from app.listings l where l.store_id = $1 and l.category_id = c.id and l.is_sellable) order by c.sort_order, c.id', [s.id]),
  });
}

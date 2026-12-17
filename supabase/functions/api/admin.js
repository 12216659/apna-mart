// /admin – everything here is for signed-in administrators only (checked once, in handleAdmin).
import { ACTIVE_STATUSES, CANCELLED_STATUSES, COMPLETED_STATUSES, TZ, audit, dateRange, fail, invalid, invalidField, iso, json, like, maskPhone, newId, notFound, ok, paged, paging, params, settings, sqlList, text, uploadImage, validImageUrl } from './lib.js';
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
      (select count(*)::int from app.banners) as banners, (select count(*)::int from app.banners where is_active) as banners_active,
      (select count(*)::int from app.store_applications where status in ('pending', 'under_review')) as store_apps,
      (select count(*)::int from app.partner_applications where status = 'pending') as partner_apps,
      (select count(*)::int from app.range_requests where status = 'pending') as range_requests`);
  return ok({
    stats: {
      users: { total: u.total, active: u.active, suspended: u.suspended },
      customers: u.customers,
      shopkeepers: u.shopkeepers,
      stores: { total: x.stores, active: x.stores_active, suspended: x.stores - x.stores_active },
      partners: { total: u.partners, active: u.partners_active },
      products: { total: x.products, blocked: x.products_blocked },
      banners: { total: x.banners, active: x.banners_active },
    },
    pending: { stores: x.store_apps, partners: x.partner_apps, rangeRequests: x.range_requests },
    queue: (await listApplications(db, { status: 'open' }, 10)).items,
  });
}

// ---------------------------------------------------------------- banners
const bannerState = (b) => {
  if (!b.is_active) return 'inactive';
  if (b.ends_at && new Date(b.ends_at) <= new Date()) return 'ended';
  return b.starts_at && new Date(b.starts_at) > new Date() ? 'scheduled' : 'live';
};
const bannerRow = (b) => ({
  id: b.id,
  title: b.title,
  description: b.description,
  promoLabel: b.promo_label,
  imageUrl: b.image_url,
  tone: b.tone,
  target: { type: b.target_type, id: b.target_id, name: b.target_name ?? null },
  isActive: b.is_active,
  state: bannerState(b),
  startsAt: iso(b.starts_at),
  endsAt: iso(b.ends_at),
  sortOrder: b.sort_order,
  updatedAt: iso(b.updated_at),
});
const BANNER = `select b.*, coalesce((select name from app.categories where id = b.target_id and b.target_type = 'category'), (select name from app.stores where id = b.target_id and b.target_type = 'store')) as target_name from app.banners b`;
const listBanners = async (db) => ok((await db.q(`${BANNER} order by b.sort_order, b.created_at, b.id`)).map(bannerRow));

/** Validates the fields present (all of them when creating) and returns column values. */
async function bannerValues(db, body, current = null) {
  const e = {};
  const row = {};
  const has = (k) => k in body;
  if (!current || has('title')) {
    row.title = text(body.title);
    if (row.title.length < 2 || row.title.length > 60) e.title = 'Title must be 2–60 characters.';
  }
  if (has('description')) row.description = text(body.description);
  if (row.description?.length > 120) e.description = 'Keep it under 120 characters.';
  if (has('promoLabel')) row.promo_label = text(body.promoLabel) || null;
  if (row.promo_label?.length > 24) e.promoLabel = 'Keep it under 24 characters.';
  if (has('imageUrl')) row.image_url = body.imageUrl || null;
  if (row.image_url && !validImageUrl(row.image_url)) e.image = 'Upload the photo first.';
  if (has('tone')) row.tone = body.tone;
  if (row.tone !== undefined && !['green', 'orange'].includes(row.tone)) e.tone = 'Choose green or orange.';
  if (has('target')) {
    const type = body.target?.type || 'none';
    const id = type === 'none' ? null : text(body.target?.id);
    const table = { category: 'app.categories', store: 'app.stores' }[type];
    if (type !== 'none' && (!table || !(await db.one(`select 1 as x from ${table} where id = $1`, [id])))) e.target = 'Choose what the banner opens.';
    Object.assign(row, { target_type: type, target_id: id });
  }
  for (const [k, col] of [['startsAt', 'starts_at'], ['endsAt', 'ends_at']]) {
    if (!has(k)) continue;
    row[col] = body[k] ? new Date(body[k]) : null;
    if (row[col] && Number.isNaN(row[col].getTime())) e[k] = 'Enter a valid date.';
    else row[col] = row[col]?.toISOString() ?? null;
  }
  const starts = row.starts_at !== undefined ? row.starts_at : current?.starts_at;
  const ends = row.ends_at !== undefined ? row.ends_at : current?.ends_at;
  if (!e.startsAt && !e.endsAt && starts && ends && new Date(ends) <= new Date(starts)) e.endsAt = 'The end must be after the start.';
  if (has('isActive')) row.is_active = Boolean(body.isActive);
  return { row, problems: Object.keys(e).length ? e : null };
}

/** Swaps a row with its neighbour and renumbers the list (banners and categories). */
async function move(db, table, id, direction) {
  const list = (await db.q(`select id from ${table} order by sort_order, id for update`)).map((r) => r.id);
  const i = list.indexOf(id);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i >= 0 && j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
  await db.q(`update ${table} t set sort_order = x.n from (select value as id, ordinality::int as n from jsonb_array_elements_text($1::text::jsonb) with ordinality) x where t.id = x.id and t.sort_order <> x.n`, [json(list)]);
}

async function handleBanners(c, admin) {
  const { db, method, path, body } = c;
  if (path === '/admin/banners' && method === 'GET') return listBanners(db);
  if (path === '/admin/banners' && method === 'POST') {
    const { row, problems } = await bannerValues(db, body);
    if (problems) return invalid(problems);
    const id = newId('bn');
    const cols = Object.keys(row);
    await db.q(`insert into app.banners (id, sort_order, ${cols.join(', ')}) select $1, coalesce(max(sort_order), 0) + 1, ${cols.map((k, i) => `$${i + 2}::${BANNER_TYPES[k] || 'text'}`).join(', ')} from app.banners`, [id, ...Object.values(row)]);
    await audit(db, admin.id, 'banner_create', 'banner', id, { title: row.title });
    return ok(bannerRow(await db.one(`${BANNER} where b.id = $1`, [id])), 201);
  }
  const m = /^\/admin\/banners\/([^/]+)(\/move)?$/.exec(path);
  if (!m) return null;
  const id = decodeURIComponent(m[1]);
  const b = await db.one('select * from app.banners where id = $1', [id]);
  if (!b) return notFound('Banner not found.');
  if (method === 'POST' && m[2]) {
    await move(db, 'app.banners', id, body.direction);
    return listBanners(db);
  }
  if (method === 'PATCH' && !m[2]) {
    const { row, problems } = await bannerValues(db, body, b);
    if (problems) return invalid(problems);
    const cols = Object.keys(row);
    if (cols.length) await db.q(`update app.banners set updated_at = now(), ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [id, ...Object.values(row)]);
    await audit(db, admin.id, 'banner_update', 'banner', id, { fields: cols });
    return ok(bannerRow(await db.one(`${BANNER} where b.id = $1`, [id])));
  }
  if (method === 'DELETE' && !m[2]) {
    await db.q('delete from app.banners where id = $1', [id]);
    await audit(db, admin.id, 'banner_delete', 'banner', id, { title: b.title });
    return ok({ id, deleted: true });
  }
  return null;
}
const BANNER_TYPES = { is_active: 'boolean', starts_at: 'timestamptz', ends_at: 'timestamptz' };

// ---------------------------------------------------------------- products
const DUPLICATE = `exists (select 1 from app.products d where d.id <> p.id and d.deleted_at is null and lower(d.name) = lower(p.name) and lower(d.unit_label) = lower(p.unit_label))`;
/** A product sold in several sizes is listed once, as its first size. */
const FIRST_SIZE = `(p.variant_group_id is null or p.id = (select v.id from app.products v where v.variant_group_id = p.variant_group_id and v.deleted_at is null order by v.variant_position, v.id limit 1))`;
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
    where (v.id = p.id or v.variant_group_id = p.variant_group_id) and v.deleted_at is null and x.deleted_at is null ${storeParam ? `and x.store_id = ${storeParam}` : ''}) sp on true
  order by is_custom desc, lower(p.name), p.id`;

async function listProducts(db, query) {
  const p = params();
  const page = paging(query, { size: 25, max: 100 });
  const where = ['p.deleted_at is null', FIRST_SIZE];
  const storeParam = query.storeId ? p.add(query.storeId) : null;
  if (storeParam) where.push(`exists (select 1 from app.store_products x where x.product_id = p.id and x.store_id = ${storeParam} and x.deleted_at is null)`);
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
  const listings = await db.q(`select ${LISTING}, s.is_live from app.listings l join app.store_status s on s.id = l.store_id where (l.product_id = $1 or l.variant_group_id = $2) and not l.is_removed order by lower(s.name), l.variant_position, l.id`, [id, p.variant_group_id]);
  const stores = listings.filter((l, i) => listings.findIndex((x) => x.store_id === l.store_id) === i);
  const sizes = p.variant_group_id ? listings : [];
  return {
    ...productRow(p),
    description: p.description,
    subcategory: p.subcategory,
    createdAt: iso(p.created_at),
    blockedAt: iso(p.blocked_at),
    stores: stores.map((l) => {
      const own = listings.filter((x) => x.store_id === l.store_id);
      const stock = own.reduce((n, x) => n + x.stock, 0);
      return { storeId: l.store_id, storeName: l.store_name, storeIsLive: l.is_live, price: Math.min(...own.map((x) => x.price)), mrp: l.mrp, stock, stockStatus: stockStatus(stock), isActive: own.some((x) => x.is_active) };
    }),
    sizes: sizes.length > 1 ? sizes.map((l) => ({ productId: l.product_id, unitLabel: l.unit_label, price: l.price, mrp: l.mrp, stock: l.stock, stockStatus: stockStatus(l.stock), isActive: l.is_active })) : [],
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
  id: s.id,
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
  const load = () => db.one(`select ${STORE_FIELDS} from app.store_status s ${STORE_STATS} where s.id = $1`, [decodeURIComponent(m[1])]);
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
  await audit(db, admin.id, active ? 'store_activate' : 'store_deactivate', 'store', s.id, { reason: reason || null });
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
    return { ...orderView(x), customer: { id: u.id, name: u.full_name, phoneMasked: maskPhone(u.phone) }, canAdminCancel: CANCELLABLE.includes(x.status) };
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
    `select store_id as "storeId", max(store_name) as name, count(*)::int as orders, sum(total)::float8 as gmv, sum(round(total * $3::numeric))::float8 as commission ${from} and status in (${COMPLETED}) group by store_id order by gmv desc limit 100`,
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
  if (method === 'POST' && path === '/admin/uploads/image') return uploadImage(c, c.body.folder === 'banners' ? 'banners' : 'products/catalogue');
  for (const handle of [handleAdminApplications, handleAdminRange, handleAccounts, handleStores, handleBanners, handleProducts, handleCategories, handleOrder, handleAdminSupport]) {
    const response = await handle(c, admin);
    if (response) return response;
  }
  return null;
}

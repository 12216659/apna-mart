// Customer data that isn't orders: /addresses, /locations/serviceability and /favourites.
import { fail, finitePoint, invalid, iso, newId, notFound, ok, params, queryPoint, storeKey, text } from './lib.js';
import { LISTING, NO_STORES_MESSAGE, isOpen, servingStores, storeProduct, withSizes, storeSummary } from './catalog.js';
import { requireUser } from './session.js';

// ---------------------------------------------------------------- addresses
const MAX_ADDRESSES = 10;
const TYPES = ['home', 'work', 'other'];
const COLUMNS = { type: 'type', house: 'house', street: 'street', area: 'area', city: 'city', state: 'state', postalCode: 'postal_code', landmark: 'landmark', latitude: 'latitude', longitude: 'longitude' };

/** A point is serviceable when at least one live store's own radius covers it. */
async function serviceabilityAt(db, point) {
  const p = params();
  const { n } = await db.one(`select count(*)::int as n from (${servingStores(p, point)}) x`, p.values);
  return { serviceable: n > 0, storeCount: n, message: n ? null : NO_STORES_MESSAGE };
}

function addressProblems(body, partial = false) {
  const e = {};
  const need = (k, msg) => {
    if ((!partial || k in body) && !text(body[k])) e[k] = msg;
    else if (text(body[k]).length > 120) e[k] = 'Keep it under 120 characters.';
  };
  need('house', 'Enter house / flat / building.');
  need('area', 'Enter area / locality.');
  need('city', 'Enter city.');
  need('state', 'Enter state.');
  ['street', 'landmark'].forEach((k) => text(body[k]).length > 120 && (e[k] = 'Keep it under 120 characters.'));
  if ((!partial || 'postalCode' in body) && !/^[1-9]\d{5}$/.test(text(body.postalCode))) e.postalCode = 'Enter a valid 6-digit PIN code.';
  if ((!partial || 'type' in body) && !TYPES.includes(body.type)) e.type = 'Choose Home, Work or Other.';
  if ((!partial || 'latitude' in body || 'longitude' in body) && !finitePoint(body)) e.latitude = 'Pick the location on the map.';
  return Object.keys(e).length ? e : null;
}

/** An address without its default flag – also what an order keeps as its snapshot. */
export const addressFields = (a) => ({
  id: a.id,
  type: a.type,
  house: a.house,
  street: a.street,
  area: a.area,
  city: a.city,
  state: a.state,
  postalCode: a.postal_code,
  landmark: a.landmark,
  latitude: a.latitude,
  longitude: a.longitude,
});
const present = async (db, a) => ({ ...addressFields(a), isDefault: a.is_default, serviceability: await serviceabilityAt(db, a) });
export const loadAddresses = (db, userId) => db.q('select * from app.addresses where user_id = $1 order by is_default desc, created_at, id', [userId]);

async function handleAddresses(c) {
  const { db, method, path, body } = c;
  if (method === 'POST' && path === '/locations/serviceability') {
    return finitePoint(body) ? ok(await serviceabilityAt(db, body)) : fail(400, 'VALIDATION_ERROR', 'latitude and longitude are required.');
  }
  const user = await requireUser(c);
  if (method === 'GET' && path === '/addresses') {
    const list = [];
    for (const a of await loadAddresses(db, user.id)) list.push(await present(db, a));
    return ok(list);
  }
  const values = () => Object.fromEntries(Object.keys(COLUMNS).filter((k) => k in body).map((k) => [COLUMNS[k], typeof body[k] === 'string' ? body[k].trim() : body[k]]));

  if (method === 'POST' && path === '/addresses') {
    const problems = addressProblems(body);
    if (problems) return invalid(problems);
    await db.q('select 1 from app.users where id = $1 for update', [user.id]); // one at a time: keeps the limit and the single default
    const { n } = await db.one('select count(*)::int as n from app.addresses where user_id = $1', [user.id]);
    if (n >= MAX_ADDRESSES) return fail(409, 'ADDRESS_LIMIT', `You can save up to ${MAX_ADDRESSES} addresses.`);
    const row = { id: newId('adr'), user_id: user.id, is_default: n === 0, ...values() };
    const cols = Object.keys(row);
    const saved = await db.one(`insert into app.addresses (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, Object.values(row));
    return ok(await present(db, saved), 201);
  }

  const m = /^\/addresses\/([^/]+)(\/default)?$/.exec(path);
  if (!m) return null;
  const address = await db.one('select * from app.addresses where id = $1 and user_id = $2', [decodeURIComponent(m[1]), user.id]);
  if (!address) return notFound('Address not found.');

  if (method === 'POST' && m[2]) {
    await db.q('update app.addresses set is_default = false where user_id = $1 and is_default', [user.id]);
    await db.q('update app.addresses set is_default = true where id = $1', [address.id]);
    return ok({ ok: true });
  }
  if (method === 'PATCH' && !m[2]) {
    const problems = addressProblems(body, true);
    if (problems) return invalid(problems);
    const row = values();
    const cols = Object.keys(row);
    const saved = cols.length ? await db.one(`update app.addresses set ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1 returning *`, [address.id, ...Object.values(row)]) : address;
    return ok(await present(db, saved));
  }
  if (method === 'DELETE' && !m[2]) {
    await db.q('delete from app.addresses where id = $1', [address.id]);
    if (address.is_default) await db.q('update app.addresses set is_default = true where id = (select id from app.addresses where user_id = $1 order by created_at, id limit 1)', [user.id]);
    return ok({ ok: true });
  }
  return null;
}

// ---------------------------------------------------------------- favourites
const MAX_FAVOURITES = 100;
const KINDS = {
  stores: { table: 'app.favourite_stores', column: 'store_id', exists: 'select 1 as x from app.stores where id = $1', missing: 'Store not found.' },
  products: { table: 'app.favourite_products', column: 'store_product_id', exists: 'select 1 as x from app.store_products where id = $1 and deleted_at is null', missing: 'Product not found.' },
};

/** Saved items always come back, marked `inRange` for the point, so the app can say "not available here". */
async function favourites(db, userId, at) {
  const distance = at ? 'app.distance_m($2::float8, $3::float8, s.latitude, s.longitude)' : 'null::float8';
  const values = at ? [userId, at.latitude, at.longitude] : [userId];
  const inRange = (s) => (at ? s.is_live && s.distance <= s.radius_metres : null);
  const stores = await db.q(`select s.*, ${distance} as distance, f.created_at as favourited_at from app.favourite_stores f join app.store_status s on s.id = f.store_id where f.user_id = $1 order by f.created_at desc`, values);
  const products = await db.q(
    `select ${LISTING}, s.availability, s.is_live, s.radius_metres, ${distance} as distance, f.created_at as favourited_at
     from app.favourite_products f join app.listings l on l.id = f.store_product_id join app.store_status s on s.id = l.store_id
     where f.user_id = $1 and l.is_sellable order by f.created_at desc`,
    values
  );
  return ok({
    stores: stores.map((s) => ({ ...storeSummary(s), inRange: inRange(s), favouritedAt: iso(s.favourited_at) })),
    products: (await withSizes(db, products)).map((l) => ({ ...storeProduct(l), storeIsOpen: isOpen(l), distanceMetres: l.distance == null ? null : Math.round(l.distance), inRange: inRange(l), favouritedAt: iso(l.favourited_at) })),
  });
}

async function handleFavourites(c) {
  const { db, method, path, query } = c;
  const user = await requireUser(c);
  if (method === 'GET' && path === '/favourites') return favourites(db, user.id, queryPoint(query));
  const m = /^\/favourites\/(stores|products)\/([^/]+)$/.exec(path);
  if (!m || !['POST', 'DELETE'].includes(method)) return null;
  const [kind, id] = [m[1], decodeURIComponent(m[2])];
  const k = KINDS[kind];
  const key = kind === 'stores' ? storeKey(id) : id;
  if (!(await db.one(k.exists, [key]))) return notFound(k.missing);
  if (method === 'DELETE') await db.q(`delete from ${k.table} where user_id = $1 and ${k.column} = $2`, [user.id, key]);
  else {
    const { n } = await db.one(`select count(*)::int as n from ${k.table} where user_id = $1 and ${k.column} <> $2`, [user.id, key]);
    if (n >= MAX_FAVOURITES) return fail(409, 'FAVOURITES_LIMIT', `You can save up to ${MAX_FAVOURITES} favourites of each kind.`);
    await db.q(`insert into ${k.table} (user_id, ${k.column}) values ($1, $2) on conflict do nothing`, [user.id, key]);
  }
  return ok({ id, kind, favourited: method === 'POST' });
}

export async function handleCustomer(c) {
  if (/^\/(addresses|locations)(\/|$)/.test(c.path)) return handleAddresses(c);
  if (/^\/favourites(\/|$)/.test(c.path)) return handleFavourites(c);
  return null;
}

// DEV-ONLY fake /favourites endpoints (docs/API_CONTRACT_DRAFT.md, F5).
// Favourites are saved per user. A product favourite is store-specific (its storeProductId),
// because price and stock belong to a store. Saved items are always returned, each marked
// `inRange` for the selected point, so the app can show "not available here" instead of
// silently hiding them.
import { fail, load, ok, save, userFromAuth } from './mockAuth';
import { distanceMetres } from './mockLocation';
import { INVENTORY, STORE, storeProduct, storeSummary, syncCatalog } from './mockCatalog';

const RADIUS_M = 500;
const LIMIT = 100;

const point = (q) => {
  const latitude = Number(q.lat);
  const longitude = Number(q.lng);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
};

function present(fav, at) {
  const stores = fav.stores
    .filter((f) => STORE[f.id])
    .map((f) => {
      const s = STORE[f.id];
      const summary = at ? storeSummary(s, at) : { ...storeSummary(s, s), distanceMetres: null };
      return { ...summary, inRange: at ? distanceMetres(at, s) <= RADIUS_M : null, favouritedAt: f.at };
    });
  const products = fav.products
    .map((f) => [f, INVENTORY.find((i) => i.id === f.id)])
    .filter(([, inv]) => inv && inv.isActive !== false) // deactivated by the shop → dropped
    .map(([f, inv]) => {
      const s = STORE[inv.storeId];
      return {
        ...storeProduct(inv),
        storeIsOpen: s.isOpen,
        distanceMetres: at ? Math.round(distanceMetres(at, s)) : null,
        inRange: at ? distanceMetres(at, s) <= RADIUS_M : null,
        favouritedAt: f.at,
      };
    });
  return { stores, products };
}

export async function handleFavourites(method, path, { query = {}, headers = {} }) {
  if (!path.startsWith('/favourites')) return null;
  const db = await load();
  syncCatalog(db);
  db.favourites = db.favourites || {};
  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  const fav = (db.favourites[user.id] = db.favourites[user.id] || { stores: [], products: [] });

  if (method === 'GET' && path === '/favourites') return ok(present(fav, point(query)));

  const m = /^\/favourites\/(stores|products)\/([^/]+)$/.exec(path);
  if (!m || !['POST', 'DELETE'].includes(method)) return null;
  const kind = m[1];
  const id = decodeURIComponent(m[2]);
  const exists = kind === 'stores' ? Boolean(STORE[id]) : INVENTORY.some((i) => i.id === id);
  if (!exists) return fail(404, 'NOT_FOUND', kind === 'stores' ? 'Store not found.' : 'Product not found.');

  const list = fav[kind];
  if (method === 'POST') {
    if (!list.some((f) => f.id === id)) {
      if (list.length >= LIMIT) return fail(409, 'FAVOURITES_LIMIT', `You can save up to ${LIMIT} favourites of each kind.`);
      list.unshift({ id, at: new Date().toISOString() }); // newest first
    }
  } else {
    fav[kind] = list.filter((f) => f.id !== id);
  }
  await save();
  return ok({ id, kind, favourited: method === 'POST' });
}

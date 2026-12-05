// DEV-ONLY fake /addresses and /locations endpoints (docs/API_CONTRACT_DRAFT.md).
// Serviceability = at least one active store whose OWN service radius covers the point (the same
// rule the catalogue uses); the app itself never decides serviceability.
import { fail, load, ok, randomIdFor, save, userFromAuth } from './mockAuth';
import { NO_STORES_MESSAGE, storesServing, syncCatalog } from './mockCatalog';

export { distanceMetres } from './mockGeo';
const TYPES = new Set(['home', 'work', 'other']);

/** Call after syncCatalog(db) so store radii and the admin cap are current. */
export function serviceabilityAt(point) {
  const stores = storesServing(point);
  return {
    serviceable: stores.length > 0,
    storeCount: stores.length,
    message: stores.length ? null : NO_STORES_MESSAGE,
  };
}

function validate(body, partial = false) {
  const e = {};
  const need = (k, msg) => {
    if (!partial || k in body) if (!String(body[k] ?? '').trim()) e[k] = msg;
  };
  need('house', 'Enter house / flat / building.');
  need('area', 'Enter area / locality.');
  need('city', 'Enter city.');
  need('state', 'Enter state.');
  if (!partial || 'postalCode' in body) if (!/^[1-9]\d{5}$/.test(String(body.postalCode || ''))) e.postalCode = 'Enter a valid 6-digit PIN code.';
  if (!partial || 'type' in body) if (!TYPES.has(body.type)) e.type = 'Choose Home, Work or Other.';
  const hasCoords = Number.isFinite(body.latitude) && Number.isFinite(body.longitude);
  if ((!partial || 'latitude' in body || 'longitude' in body) && !hasCoords) e.latitude = 'Pick the location on the map.';
  return e;
}

const PICK = ['type', 'house', 'street', 'area', 'city', 'state', 'postalCode', 'landmark', 'latitude', 'longitude'];
const pick = (body) => Object.fromEntries(PICK.filter((k) => k in body).map((k) => [k, typeof body[k] === 'string' ? body[k].trim() : body[k]]));
const present = (a) => ({ ...a, serviceability: serviceabilityAt(a) });

export async function handleLocation(method, path, { body = {}, headers = {} }) {
  if (!path.startsWith('/addresses') && !path.startsWith('/locations')) return null;
  const db = await load();
  syncCatalog(db);

  if (method === 'POST' && path === '/locations/serviceability') {
    if (!Number.isFinite(body.latitude) || !Number.isFinite(body.longitude)) return fail(400, 'VALIDATION_ERROR', 'latitude and longitude are required.');
    return ok(serviceabilityAt(body));
  }

  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  const mine = () => db.addresses.filter((a) => a.userId === user.id);

  if (method === 'GET' && path === '/addresses') {
    return ok(mine().sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).map(({ userId: _u, ...a }) => present(a)));
  }

  if (method === 'POST' && path === '/addresses') {
    const fieldErrors = validate(body);
    if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
    if (mine().length >= 10) return fail(409, 'ADDRESS_LIMIT', 'You can save up to 10 addresses.');
    const address = { id: randomIdFor('adr'), userId: user.id, landmark: '', street: '', ...pick(body), isDefault: mine().length === 0 };
    db.addresses.push(address);
    await save();
    const { userId: _u, ...out } = address;
    return ok(present(out), 201);
  }

  const m = /^\/addresses\/([^/]+)(\/default)?$/.exec(path);
  if (!m) return null;
  const address = mine().find((a) => a.id === decodeURIComponent(m[1]));
  if (!address) return fail(404, 'NOT_FOUND', 'Address not found.');

  if (method === 'POST' && m[2]) {
    mine().forEach((a) => (a.isDefault = a.id === address.id));
    await save();
    return ok({ ok: true });
  }
  if (method === 'PATCH' && !m[2]) {
    const fieldErrors = validate(body, true);
    if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
    Object.assign(address, pick(body));
    await save();
    const { userId: _u, ...out } = address;
    return ok(present(out));
  }
  if (method === 'DELETE' && !m[2]) {
    db.addresses = db.addresses.filter((a) => a.id !== address.id);
    if (address.isDefault) {
      const next = db.addresses.find((a) => a.userId === user.id);
      if (next) next.isDefault = true;
    }
    await save();
    return ok({ ok: true });
  }
  return null;
}

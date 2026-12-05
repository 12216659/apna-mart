// DEV-ONLY store service-range changes (docs/API_CONTRACT_DRAFT.md § Store service range).
// A shopkeeper can only REQUEST a new range; an admin approves or rejects it. The approved value
// is stored on the store (storeOverrides.serviceRadiusMetres); what customers see is that value
// capped by the platform maximum (mockCatalog.syncCatalog → store.radiusMetres).
import { fail, ok, randomIdFor, save } from './mockAuth';
import { notify } from './mockNotify';
import { SERVICE_RANGE_OPTIONS, STORE, platformSettings, syncCatalog } from './mockCatalog';

const fmt = (m) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
const requests = (db) => (db.rangeRequests = db.rangeRequests || []);
const pendingFor = (db, storeId) => requests(db).find((r) => r.storeId === storeId && r.status === 'pending') || null;

/** Latest request of a store (pending first), as the shopkeeper sees it. */
export function rangeRequestView(db, storeId) {
  const mine = requests(db).filter((r) => r.storeId === storeId);
  const r = mine.find((x) => x.status === 'pending') || mine[mine.length - 1];
  if (!r) return null;
  return {
    id: r.id,
    fromMetres: r.fromMetres,
    requestedMetres: r.requestedMetres,
    reason: r.reason,
    status: r.status,
    requestedAt: r.requestedAt,
    decidedAt: r.decidedAt,
    decisionReason: r.decisionReason,
  };
}

/** Range fields added to GET /shopkeeper/store. */
export function storeRangeFields(db, store) {
  const max = platformSettings(db).maxServiceRadiusMetres;
  return {
    serviceRadiusMetres: store.serviceRadiusMetres,
    effectiveRadiusMetres: store.radiusMetres,
    maxServiceRadiusMetres: max,
    serviceRangeOptions: SERVICE_RANGE_OPTIONS.map((metres) => ({ metres, allowed: metres <= max })),
    serviceRangeRequest: rangeRequestView(db, store.id),
  };
}

/** Shopkeeper routes. `store` is the caller's own store (already resolved and authorised). */
export async function handleShopServiceRange(db, user, store, method, path, body) {
  if (path !== '/shopkeeper/store/service-range') return null;
  if (method === 'POST') {
    const metres = Number(body.serviceRadiusMetres);
    const max = platformSettings(db).maxServiceRadiusMetres;
    const reason = String(body.reason || '').trim();
    const fieldErrors = {};
    if (!SERVICE_RANGE_OPTIONS.includes(metres)) fieldErrors.serviceRadiusMetres = 'Choose a service range.';
    else if (metres > max) fieldErrors.serviceRadiusMetres = `Apna Mart currently allows up to ${fmt(max)}.`;
    else if (metres === store.serviceRadiusMetres) fieldErrors.serviceRadiusMetres = 'This is already your service range.';
    if (reason.length > 300) fieldErrors.reason = 'Keep the reason under 300 characters.';
    if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
    if (pendingFor(db, store.id)) return fail(409, 'RANGE_REQUEST_PENDING', 'You already have a range change waiting for Apna Mart. Cancel it to ask for a different range.');
    requests(db).push({
      id: randomIdFor('rng'),
      storeId: store.id,
      userId: user.id,
      fromMetres: store.serviceRadiusMetres,
      requestedMetres: metres,
      reason: reason || null,
      status: 'pending',
      requestedAt: new Date().toISOString(),
      decidedAt: null,
      decidedBy: null,
      decisionReason: null,
    });
    await save();
    return ok(rangeRequestView(db, store.id), 201);
  }
  if (method === 'DELETE') {
    const r = pendingFor(db, store.id);
    if (!r) return fail(404, 'NOT_FOUND', 'No range change is waiting.');
    r.status = 'cancelled';
    r.decidedAt = new Date().toISOString();
    await save();
    return ok({ ok: true });
  }
  return null;
}

function adminView(db, r) {
  const s = STORE[r.storeId];
  const owner = db.users.find((u) => u.id === r.userId);
  return {
    id: r.id,
    status: r.status,
    store: s ? { id: s.id, name: s.name, address: s.address, currentMetres: s.serviceRadiusMetres } : { id: r.storeId, name: r.storeId },
    owner: owner ? { id: owner.id, name: owner.fullName } : null,
    fromMetres: r.fromMetres,
    requestedMetres: r.requestedMetres,
    reason: r.reason,
    requestedAt: r.requestedAt,
    decidedAt: r.decidedAt,
    decisionReason: r.decisionReason,
  };
}

export const pendingRangeRequests = (db) => requests(db).filter((r) => r.status === 'pending').length;

/** Admin routes (caller already checked to be an admin). */
export async function handleAdminServiceRange(db, admin, method, path, body, query) {
  if (method === 'GET' && path === '/admin/range-requests') {
    const status = query.status || 'pending';
    const list = requests(db)
      .filter((r) => status === 'all' || r.status === status)
      .slice()
      .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1))
      .map((r) => adminView(db, r));
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
    return ok({ items: list.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: list.length, hasMore: page * pageSize < list.length });
  }
  const m = /^\/admin\/range-requests\/([^/]+)\/(approve|reject)$/.exec(path);
  if (method !== 'POST' || !m) return null;
  const r = requests(db).find((x) => x.id === decodeURIComponent(m[1]));
  if (!r) return fail(404, 'NOT_FOUND', 'Request not found.');
  if (r.status !== 'pending') return fail(409, 'ALREADY_DECIDED', 'This request was already decided.', { details: { status: r.status } });
  const now = new Date().toISOString();
  if (m[2] === 'approve') {
    const max = platformSettings(db).maxServiceRadiusMetres;
    if (r.requestedMetres > max)
      return fail(409, 'ABOVE_MAX_RANGE', `The platform maximum is ${fmt(max)}. Raise it in Settings first, or reject this request.`, { details: { maxServiceRadiusMetres: max } });
    db.storeOverrides = db.storeOverrides || {};
    db.storeOverrides[r.storeId] = { ...(db.storeOverrides[r.storeId] || {}), serviceRadiusMetres: r.requestedMetres };
    Object.assign(r, { status: 'approved', decidedAt: now, decidedBy: admin.id });
    notify(db, r.userId, 'range_request_approved', {
      title: 'Service range updated',
      body: `Your store now serves customers within ${fmt(r.requestedMetres)}.`,
      params: { range: fmt(r.requestedMetres) },
      data: {},
    });
  } else {
    const reason = String(body.reason || '').trim();
    if (reason.length < 3 || reason.length > 300) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
    Object.assign(r, { status: 'rejected', decidedAt: now, decidedBy: admin.id, decisionReason: reason });
    notify(db, r.userId, 'range_request_rejected', { title: 'Range change not approved', body: reason, params: { reason }, data: {} });
  }
  await save();
  syncCatalog(db);
  return ok(adminView(db, r));
}

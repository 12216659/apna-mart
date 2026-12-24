// Store service range: a shopkeeper asks, an admin decides. What customers get is the approved range
// capped by the platform maximum (app.store_status.radius_metres).
import { audit, fail, invalid, invalidField, iso, newId, notFound, ok, paged, paging, settings, text } from './lib.js';
import { SERVICE_RANGE_OPTIONS } from './catalog.js';
import { notify } from './notifications.js';

export const formatRange = (m) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
export const rangeOptions = (max) => SERVICE_RANGE_OPTIONS.map((metres) => ({ metres, allowed: metres <= max }));

async function latestRequest(db, storeId) {
  const r = await db.one("select * from app.range_requests where store_id = $1 order by (status = 'pending') desc, requested_at desc limit 1", [storeId]);
  return r && { id: r.id, fromMetres: r.from_metres, requestedMetres: r.requested_metres, reason: r.reason, status: r.status, requestedAt: iso(r.requested_at), decidedAt: iso(r.decided_at), decisionReason: r.decision_reason };
}

/** Range fields of GET /shopkeeper/store. `s` comes from app.store_status. */
export async function storeRangeFields(db, s) {
  const { maxServiceRadiusMetres } = await settings(db);
  return {
    serviceRadiusMetres: s.service_radius_metres,
    effectiveRadiusMetres: s.radius_metres,
    maxServiceRadiusMetres,
    serviceRangeOptions: rangeOptions(maxServiceRadiusMetres),
    serviceRangeRequest: await latestRequest(db, s.id),
  };
}

/** /shopkeeper/store/service-range – `store` is the caller's own. */
export async function handleShopRange(c, user, store) {
  const { db, method, body } = c;
  if (method === 'DELETE') {
    const rows = await db.q("update app.range_requests set status = 'cancelled', decided_at = now() where store_id = $1 and status = 'pending' returning id", [store.id]);
    return rows.length ? ok({ ok: true }) : notFound('No range change is waiting.');
  }
  if (method !== 'POST') return null;
  const metres = Number(body.serviceRadiusMetres);
  const reason = text(body.reason);
  const { maxServiceRadiusMetres: max } = await settings(db);
  const e = {};
  if (!SERVICE_RANGE_OPTIONS.includes(metres)) e.serviceRadiusMetres = 'Choose a service range.';
  else if (metres > max) e.serviceRadiusMetres = `Apna Mart currently allows up to ${formatRange(max)}.`;
  else if (metres === store.service_radius_metres) e.serviceRadiusMetres = 'This is already your service range.';
  if (reason.length > 300) e.reason = 'Keep the reason under 300 characters.';
  if (Object.keys(e).length) return invalid(e);
  const rows = await db.q(
    `insert into app.range_requests (id, store_id, user_id, from_metres, requested_metres, reason) values ($1, $2, $3, $4, $5, $6)
     on conflict (store_id) where status = 'pending' do nothing returning id`,
    [newId('rng'), store.id, user.id, store.service_radius_metres, metres, reason || null]
  );
  if (!rows.length) return fail(409, 'RANGE_REQUEST_PENDING', 'You already have a range change waiting for Apna Mart. Cancel it to ask for a different range.');
  return ok(await latestRequest(db, store.id), 201);
}

// ---------------------------------------------------------------- admin
const SELECT = `select r.*, s.name as store_name, s.address, s.service_radius_metres, u.full_name as owner_name, count(*) over () as total
  from app.range_requests r join app.stores s on s.id = r.store_id join app.users u on u.id = r.user_id`;
const adminView = (r) => ({
  id: r.id,
  status: r.status,
  store: { id: String(r.store_id), name: r.store_name, address: r.address, currentMetres: r.service_radius_metres },
  owner: { id: r.user_id, name: r.owner_name },
  fromMetres: r.from_metres,
  requestedMetres: r.requested_metres,
  reason: r.reason,
  requestedAt: iso(r.requested_at),
  decidedAt: iso(r.decided_at),
  decisionReason: r.decision_reason,
});

export async function handleAdminRange(c, admin) {
  const { db, method, path, body, query } = c;
  if (method === 'GET' && path === '/admin/range-requests') {
    const page = paging(query);
    const status = query.status || 'pending';
    return ok(paged(await db.q(`${SELECT} where ($1 = 'all' or r.status = $1) order by r.requested_at desc, r.id limit ${page.pageSize} offset ${page.offset}`, [status]), page, adminView));
  }
  const m = /^\/admin\/range-requests\/([^/]+)\/(approve|reject)$/.exec(path);
  if (method !== 'POST' || !m) return null;
  const r = await db.one('select * from app.range_requests where id = $1 for update', [decodeURIComponent(m[1])]);
  if (!r) return notFound('Request not found.');
  if (r.status !== 'pending') return fail(409, 'ALREADY_DECIDED', 'This request was already decided.', { details: { status: r.status } });
  const decide = (status, reason = null) => db.q('update app.range_requests set status = $2, decided_at = now(), decided_by = $3, decision_reason = $4 where id = $1', [r.id, status, admin.id, reason]);

  if (m[2] === 'approve') {
    const { maxServiceRadiusMetres: max } = await settings(db);
    if (r.requested_metres > max) return fail(409, 'ABOVE_MAX_RANGE', `The platform maximum is ${formatRange(max)}. Raise it in Settings first, or reject this request.`, { details: { maxServiceRadiusMetres: max } });
    await db.q('update app.stores set service_radius_metres = $2 where id = $1', [r.store_id, r.requested_metres]);
    await decide('approved');
    const range = formatRange(r.requested_metres);
    await notify(db, r.user_id, 'range_request_approved', { title: 'Service range updated', body: `Your store now serves customers within ${range}.`, params: { range } });
  } else {
    const reason = text(body.reason);
    if (reason.length < 3 || reason.length > 300) return invalidField('reason', 'Give a reason (3–300 characters).');
    await decide('rejected', reason);
    await notify(db, r.user_id, 'range_request_rejected', { title: 'Range change not approved', body: reason, params: { reason } });
  }
  await audit(db, admin.id, `range_${m[2]}`, 'store', String(r.store_id), { requestId: r.id, metres: r.requested_metres });
  return ok(adminView(await db.one(`${SELECT} where r.id = $1`, [r.id])));
}

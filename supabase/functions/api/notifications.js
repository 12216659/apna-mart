// /notifications – in-app notifications. Other modules call notify() on real events. `type` + `params`
// let the app show them in the user's language; `title` / `body` are the English fallback.
import { fail, iso, json, newId, notFound, ok, paged, paging } from './lib.js';
import { liveAddress } from './live.js';
import { requireUser } from './session.js';

// type → preference that must be on. Types not listed (account notices) are always sent.
const PREF_FOR = {
  order_placed: 'orderUpdates',
  order_accepted: 'orderUpdates',
  order_preparing: 'orderUpdates',
  order_rejected: 'orderUpdates',
  order_ready_pickup: 'orderUpdates',
  partner_assigned: 'orderUpdates',
  out_for_delivery: 'orderUpdates',
  order_delivered: 'orderUpdates',
  order_collected: 'orderUpdates',
  order_pickup_verified: 'orderUpdates',
  order_cancelled_admin: 'orderUpdates',
  payment_late: 'orderUpdates',
  payment_refunded: 'orderUpdates',
  order_collected_by_partner: 'newOrders',
  customer_arrived: 'newOrders',
  new_order: 'newOrders',
  order_cancelled_by_customer: 'newOrders',
  delivery_request: 'deliveryRequests',
};
const DEFAULT_PREFS = { orderUpdates: true, newOrders: true, deliveryRequests: true, offers: false, account: true };
const PREFS_BY_ROLE = { customer: ['orderUpdates', 'offers'], shopkeeper: ['newOrders'], delivery: ['deliveryRequests'], admin: [] };
const KEEP = 100;

export async function notify(db, userId, type, { title, body, params = {}, data = {} }) {
  if (!userId) return;
  db.touched?.add(userId);
  const sent = await db.q(
    `insert into app.notifications (id, user_id, type, title, body, params, data)
     select $1::text, $2::text, $3::text, $4::text, $5::text, $6::text::jsonb, $7::text::jsonb
     where $8::text is null or coalesce((select (prefs ->> $8::text)::boolean from app.notification_prefs where user_id = $2::text), true)
     returning seq`,
    [newId('ntf'), userId, type, title, body, json(params), json(data), PREF_FOR[type] ?? null]
  );
  if (!sent.length) return;
  db.outbox?.push({ userId, title, body, data: { ...data, type } }); // pushed once the change is saved (app.js)
  await db.q(`delete from app.notifications where user_id = $1 and seq <= (select seq from app.notifications where user_id = $1 order by seq desc offset ${KEEP} limit 1)`, [userId]);
}

/** Push copies of the notifications a request created. Never fails the request: the in-app list is the record. */
export async function pushAll(db, push, outbox, log) {
  if (!push || !outbox.length) return;
  try {
    const devices = await db.q('select user_id, token from app.devices where user_id in (select jsonb_array_elements_text($1::text::jsonb))', [json([...new Set(outbox.map((m) => m.userId))])]);
    const messages = outbox.flatMap(({ userId, ...m }) => devices.filter((d) => d.user_id === userId).map((d) => ({ to: d.token, sound: 'default', ...m })));
    if (messages.length) await push(messages);
  } catch (error) {
    log(`Push failed: ${error?.message || error}`);
  }
}

const unread = async (db, userId) => (await db.one('select count(*)::int as n from app.notifications where user_id = $1 and not read', [userId])).n;

async function preferences(db, user) {
  const keys = PREFS_BY_ROLE[user.role] || [];
  const saved = (await db.one('select prefs from app.notification_prefs where user_id = $1', [user.id]))?.prefs || {};
  return { keys, preferences: Object.fromEntries(keys.map((k) => [k, saved[k] ?? DEFAULT_PREFS[k]])) };
}

export async function handleNotifications(c) {
  const { db, method, path, body, query } = c;
  if (!path.startsWith('/notifications')) return null;
  const user = await requireUser(c);

  if (method === 'GET' && path === '/notifications') {
    const p = paging(query);
    const rows = await db.q('select *, count(*) over () as total from app.notifications where user_id = $1 order by seq desc limit $2 offset $3', [user.id, p.pageSize, p.offset]);
    const list = paged(rows, p, (n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, params: n.params, data: n.data, read: n.read, createdAt: iso(n.created_at) }));
    return ok({ ...list, unreadCount: await unread(db, user.id) });
  }
  if (method === 'GET' && path === '/notifications/live') return liveAddress(c, user);
  if (method === 'GET' && path === '/notifications/unread-count') return ok({ unreadCount: await unread(db, user.id) });
  if (method === 'POST' && path === '/notifications/read-all') {
    await db.q('update app.notifications set read = true where user_id = $1 and not read', [user.id]);
    return ok({ unreadCount: 0 });
  }
  let m = /^\/notifications\/([^/]+)\/read$/.exec(path);
  if (method === 'POST' && m) {
    const rows = await db.q('update app.notifications set read = true where user_id = $1 and id = $2 returning id', [user.id, decodeURIComponent(m[1])]);
    return rows.length ? ok({ unreadCount: await unread(db, user.id) }) : notFound('Notification not found.');
  }
  if (path === '/notifications/preferences' && method === 'GET') return ok(await preferences(db, user));
  if (path === '/notifications/preferences' && method === 'PATCH') {
    const keys = PREFS_BY_ROLE[user.role] || [];
    const bad = Object.keys(body).filter((k) => !keys.includes(k) || typeof body[k] !== 'boolean');
    if (bad.length) return fail(400, 'VALIDATION_ERROR', `Unknown or invalid preference: ${bad.join(', ')}`);
    await db.q(
      `insert into app.notification_prefs as p (user_id, prefs) values ($1, $2::text::jsonb)
       on conflict (user_id) do update set prefs = p.prefs || excluded.prefs`,
      [user.id, json(body)]
    );
    return ok(await preferences(db, user));
  }
  // Push tokens. One row per device; registering again moves it to this user.
  if (method === 'POST' && path === '/notifications/devices') {
    const token = String(body.token || '');
    if (!/^(ExponentPushToken|ExpoPushToken)\[.+\]$/.test(token)) return fail(400, 'VALIDATION_ERROR', 'Invalid push token.');
    await db.q(
      `insert into app.devices (token, user_id, platform) values ($1, $2, $3)
       on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, created_at = now()`,
      [token, user.id, String(body.platform || 'unknown').slice(0, 20)]
    );
    return ok({ registered: true });
  }
  m = /^\/notifications\/devices\/(.+)$/.exec(path);
  if (method === 'DELETE' && m) {
    await db.q('delete from app.devices where token = $1 and user_id = $2', [decodeURIComponent(m[1]), user.id]);
    return ok({ removed: true });
  }
  return null;
}

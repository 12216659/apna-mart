// DEV-ONLY notifications (docs/API_CONTRACT_DRAFT.md, F11).
// Other mock modules call notify() on real events (order placed / accepted / out for delivery /
// delivered, new order for the shop, delivery requests for riders, application decisions).
// Each notification has a `type` + `params` so the app shows it in the user's language; `title`
// and `body` are an English fallback (what a push message would carry). Preferences decide which
// kinds a person receives. Push delivery itself is the backend's job (Expo push service).
import { fail, load, ok, randomIdFor, save, userFromAuth } from './mockAuth';

const MAX_PER_USER = 100;

// type → preference key that must be on for it to be sent.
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
  order_collected_by_partner: 'newOrders',
  customer_arrived: 'newOrders',
  order_cancelled_admin: 'orderUpdates',
  new_order: 'newOrders',
  order_cancelled_by_customer: 'newOrders',
  delivery_request: 'deliveryRequests',
  application_approved: 'account',
  application_rejected: 'account',
  range_request_approved: 'account',
  range_request_rejected: 'account',
};

export const DEFAULT_PREFS = { orderUpdates: true, newOrders: true, deliveryRequests: true, offers: false, account: true };
// Account notices (application decisions) are always sent, so they have no switch.
const PREFS_BY_ROLE = {
  customer: ['orderUpdates', 'offers'],
  shopkeeper: ['newOrders'],
  delivery: ['deliveryRequests'],
  admin: [],
};

const prefsOf = (db, userId) => ({ ...DEFAULT_PREFS, ...((db.notificationPrefs || {})[userId] || {}) });

/** Store a notification for `userId` unless their preferences turn this kind off. */
export function notify(db, userId, type, { title, body, params = {}, data = {} }) {
  if (!userId) return null;
  const pref = PREF_FOR[type];
  if (pref && pref !== 'account' && !prefsOf(db, userId)[pref]) return null;
  db.notifications = db.notifications || {};
  const list = (db.notifications[userId] = db.notifications[userId] || []);
  const n = { id: randomIdFor('ntf'), type, title, body, params, data, read: false, createdAt: new Date().toISOString() };
  list.unshift(n);
  if (list.length > MAX_PER_USER) list.length = MAX_PER_USER;
  return n;
}

export async function handleNotifications(method, path, { body = {}, query = {}, headers = {} }) {
  if (!path.startsWith('/notifications')) return null;
  if (method === 'GET' && path === '/notifications/live') return ok({ url: null, key: null, topic: null, catalogTopic: null }); // one device: polling is enough
  const db = await load();
  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  db.notifications = db.notifications || {};
  const list = (db.notifications[user.id] = db.notifications[user.id] || []);

  if (method === 'GET' && path === '/notifications') {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
    const items = list.slice((page - 1) * pageSize, page * pageSize);
    return ok({ items, page, pageSize, total: list.length, hasMore: page * pageSize < list.length, unreadCount: list.filter((n) => !n.read).length });
  }
  if (method === 'GET' && path === '/notifications/unread-count') return ok({ unreadCount: list.filter((n) => !n.read).length });

  if (method === 'POST' && path === '/notifications/read-all') {
    list.forEach((n) => (n.read = true));
    await save();
    return ok({ unreadCount: 0 });
  }
  const m = /^\/notifications\/([^/]+)\/read$/.exec(path);
  if (method === 'POST' && m) {
    const n = list.find((x) => x.id === decodeURIComponent(m[1]));
    if (!n) return fail(404, 'NOT_FOUND', 'Notification not found.');
    n.read = true;
    await save();
    return ok({ unreadCount: list.filter((x) => !x.read).length });
  }

  if (path === '/notifications/preferences') {
    const keys = PREFS_BY_ROLE[user.role] || [];
    if (method === 'GET') {
      const p = prefsOf(db, user.id);
      return ok({ keys, preferences: Object.fromEntries(keys.map((k) => [k, p[k]])) });
    }
    if (method === 'PATCH') {
      const bad = Object.keys(body).filter((k) => !keys.includes(k) || typeof body[k] !== 'boolean');
      if (bad.length) return fail(400, 'VALIDATION_ERROR', `Unknown or invalid preference: ${bad.join(', ')}`);
      db.notificationPrefs = db.notificationPrefs || {};
      db.notificationPrefs[user.id] = { ...prefsOf(db, user.id), ...body };
      await save();
      const p = prefsOf(db, user.id);
      return ok({ keys, preferences: Object.fromEntries(keys.map((k) => [k, p[k]])) });
    }
  }

  // Push tokens (Expo push). One token per device; re-registering moves it to this user.
  if (method === 'POST' && path === '/notifications/devices') {
    const token = String(body.token || '');
    if (!/^(ExponentPushToken|ExpoPushToken)\[.+\]$/.test(token)) return fail(400, 'VALIDATION_ERROR', 'Invalid push token.');
    db.devices = db.devices || {};
    Object.keys(db.devices).forEach((uid) => (db.devices[uid] = db.devices[uid].filter((d) => d.token !== token)));
    db.devices[user.id] = [...(db.devices[user.id] || []), { token, platform: body.platform || 'unknown', at: new Date().toISOString() }];
    await save();
    return ok({ registered: true });
  }
  const dm = /^\/notifications\/devices\/(.+)$/.exec(path);
  if (method === 'DELETE' && dm) {
    const token = decodeURIComponent(dm[1]);
    db.devices = db.devices || {};
    db.devices[user.id] = (db.devices[user.id] || []).filter((d) => d.token !== token);
    await save();
    return ok({ removed: true });
  }
  return null;
}

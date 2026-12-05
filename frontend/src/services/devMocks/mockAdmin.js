// DEV-ONLY fake /admin endpoints (docs/API_CONTRACT_DRAFT.md, F10).
// Applies the rules the real backend must apply: admin role only; approving a store application
// creates the store (closed, pickup-only until the shop sets it up) and links it to the owner;
// rejecting needs a reason the applicant sees; suspending signs the user out everywhere;
// deactivated stores disappear for customers; admin cancel restores stock; settings feed the
// commission and partner payout used everywhere else.
import { fail, load, maskPhone, ok, save, userFromAuth } from './mockAuth';
import { notify } from './mockNotify';
import { CATEGORY, INVENTORY, PRODUCT, SERVICE_RANGE_OPTIONS, STORE, categoryList, platformSettings, syncCatalog } from './mockCatalog';
import { recordStock } from './mockShop';
import { deliveryView } from './mockOrders';
import { adminStoreApplication, handleAdminStoreApplications } from './mockShopApplications';
import { handleAdminServiceRange, pendingRangeRequests } from './mockServiceRange';

const GROUPS = {
  active: ['placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery'],
  completed: ['delivered', 'collected'],
  cancelled: ['cancelled', 'rejected'],
};
// The pipeline buckets shown on the dashboard, in flow order.
const PIPELINE = [
  ['placed', ['placed']],
  ['accepted', ['confirmed', 'preparing']],
  ['ready', ['ready', 'ready_for_pickup']],
  ['withPartner', ['assigned', 'picked_up', 'out_for_delivery']],
];
const ADMIN_CANCELLABLE = ['placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned'];
const OPEN_APPLICATION = ['pending', 'under_review'];

const sameDay = (iso, d) => new Date(iso).toDateString() === d.toDateString();
const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const paginate = (list, q) => {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 25));
  return { items: list.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: list.length, hasMore: page * pageSize < list.length };
};
const matchesApp = (q, a) => !q || [a.store?.name, a.applicant?.name, a.reference, a.store?.city].some((f) => String(f || '').toLowerCase().includes(String(q).toLowerCase()));
const matches = (q, ...fields) => !q || fields.some((f) => String(f || '').toLowerCase().includes(String(q).toLowerCase()));

/** Sample applications for the seeded pending accounts, so the queue isn't empty in dev. */
function ensureSeedApplications(db) {
  db.storeApplications = db.storeApplications || [];
  db.partnerApplications = db.partnerApplications || [];
  const shop = db.users.find((u) => u.username === 'shop_pending');
  if (shop && shop.approvalStatus === 'pending' && !db.storeApplications.some((a) => a.userId === shop.id)) {
    db.storeApplications.push({
      id: 'app_seed_store',
      userId: shop.id,
      status: 'pending',
      submittedAt: new Date(Date.now() - 3 * 3600000).toISOString(),
      store: { name: 'Corner Kirana (dev sample)', category: 'grocery', address: '7-1-21, Ameerpet X Roads, Hyderabad 500016', latitude: 17.4372, longitude: 78.4462 },
    });
  }
  const rider = db.users.find((u) => u.username === 'rider_pending');
  if (rider && rider.approvalStatus === 'pending' && !db.partnerApplications.some((a) => a.userId === rider.id)) {
    db.partnerApplications.push({ id: 'app_seed_partner', userId: rider.id, status: 'pending', submittedAt: new Date(Date.now() - 5 * 3600000).toISOString(), vehicle: { type: 'scooter', number: 'TS09XY4321' } });
    db.partners = db.partners || {};
    db.partners[rider.id] = { online: false, location: null, vehicle: { type: 'scooter', number: 'TS09XY4321' } };
  }
}

function applications(db) {
  const person = (id) => db.users.find((u) => u.id === id);
  // Applications whose mobile number was never verified are not submitted yet → not listed.
  const stores = (db.storeApplications || []).filter((a) => a.status !== 'unverified').map((a) => adminStoreApplication(db, a));
  const partners = (db.partnerApplications || []).map((a) => {
    const u = person(a.userId);
    return { id: a.id, type: 'partner', status: a.status, submittedAt: a.submittedAt, decidedAt: a.decidedAt ?? null, reason: a.reason ?? null, applicant: { id: u?.id, name: u?.fullName, phoneMasked: maskPhone(u?.phone || ''), username: u?.username }, vehicle: a.vehicle };
  });
  return [...stores, ...partners].sort((x, y) => y.submittedAt.localeCompare(x.submittedAt));
}

function revokeSessions(db, userId) {
  Object.keys(db.access || {}).forEach((k) => db.access[k].userId === userId && delete db.access[k]);
  Object.keys(db.refresh || {}).forEach((k) => db.refresh[k].userId === userId && delete db.refresh[k]);
}

function orderRow(db, o) {
  const c = db.users.find((u) => u.id === o.userId);
  return { id: o.id, orderNumber: o.orderNumber, status: o.status, fulfilment: o.fulfilment, placedAt: o.placedAt, total: o.total, itemCount: o.itemCount, storeId: o.store.id, storeName: o.store.name, customerName: c?.fullName || 'Customer', partnerName: o.delivery?.partnerName ?? null };
}

function orderDetail(db, o) {
  const c = db.users.find((u) => u.id === o.userId);
  const { userId: _u, delivery, ...rest } = o;
  return { ...rest, delivery: deliveryView(delivery), customer: { id: c?.id, name: c?.fullName, phoneMasked: maskPhone(c?.phone || '') }, canAdminCancel: ADMIN_CANCELLABLE.includes(o.status) };
}

function storeRow(db, s) {
  const owner = db.users.find((u) => u.storeId === s.id);
  const orders = db.orders.filter((o) => o.store.id === s.id);
  return {
    id: s.id,
    name: s.name,
    category: s.category,
    address: s.address,
    isActive: s.isActive !== false,
    isOpen: Boolean(s.isOpen),
    availability: s.availability,
    serviceRadiusMetres: s.serviceRadiusMetres,
    effectiveRadiusMetres: s.radiusMetres,
    owner: owner ? { id: owner.id, name: owner.fullName, phoneMasked: maskPhone(owner.phone), suspended: Boolean(owner.suspended) } : null,
    orders: orders.length,
    gmv: orders.filter((o) => GROUPS.completed.includes(o.status)).reduce((n, o) => n + o.total, 0),
    products: INVENTORY.filter((i) => i.storeId === s.id).length,
  };
}

function personRow(db, u) {
  const orders = db.orders.filter((o) => o.userId === u.id);
  const p = (db.partners || {})[u.id];
  const deliveries = db.orders.filter((o) => o.delivery?.partnerId === u.id && o.status === 'delivered');
  return {
    id: u.id,
    name: u.fullName,
    username: u.username,
    phoneMasked: maskPhone(u.phone),
    role: u.role,
    approvalStatus: u.approvalStatus,
    suspended: Boolean(u.suspended),
    suspendReason: u.suspendReason ?? null,
    orders: orders.length,
    spent: orders.filter((o) => GROUPS.completed.includes(o.status)).reduce((n, o) => n + o.total, 0),
    vehicle: p?.vehicle ?? null,
    online: p ? Boolean(p.online) : null,
    deliveries: deliveries.length,
  };
}

export async function handleAdmin(method, path, { body = {}, query = {}, headers = {} }) {
  if (!path.startsWith('/admin')) return null;
  const db = await load();
  db.orders = db.orders || [];
  syncCatalog(db);
  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  if (user.role !== 'admin') return fail(403, 'FORBIDDEN', 'Admins only.');
  ensureSeedApplications(db);
  const settings = platformSettings(db);

  // ---- dashboard ----
  if (method === 'GET' && path === '/admin/dashboard') {
    const today = new Date();
    const todays = db.orders.filter((o) => sameDay(o.placedAt, today) && !GROUPS.cancelled.includes(o.status));
    const completedToday = db.orders.filter((o) => GROUPS.completed.includes(o.status) && o.completedAt && sameDay(o.completedAt, today));
    const queue = applications(db).filter((a) => OPEN_APPLICATION.includes(a.status));
    return ok({
      queue: queue.slice(0, 10),
      pending: { stores: queue.filter((a) => a.type === 'store').length, partners: queue.filter((a) => a.type === 'partner').length, rangeRequests: pendingRangeRequests(db) },
      pipeline: PIPELINE.map(([key, statuses]) => ({ key, count: db.orders.filter((o) => statuses.includes(o.status)).length })),
      today: {
        orders: todays.length,
        gmv: todays.reduce((n, o) => n + o.total, 0),
        commission: completedToday.reduce((n, o) => n + Math.round(o.total * settings.commissionRate), 0),
        completed: completedToday.length,
      },
      counts: {
        customers: db.users.filter((u) => u.role === 'customer').length,
        activeStores: Object.values(STORE).filter((s) => s.isActive !== false).length,
        partners: db.users.filter((u) => u.role === 'delivery' && u.approvalStatus === 'approved' && !u.suspended).length,
        partnersOnline: Object.entries(db.partners || {}).filter(([, p]) => p.online).length,
      },
    });
  }

  // ---- applications ----
  // Store applications: detail, review, request-info, approve (+ username), reject, reset access.
  const storeApp = await handleAdminStoreApplications(db, user, method, path, body, query);
  if (storeApp) return storeApp;
  const range = await handleAdminServiceRange(db, user, method, path, body, query);
  if (range) return range;

  if (method === 'GET' && path === '/admin/applications') {
    // status: new (pending, never opened) | open (pending + under review) | pending | under_review | approved | rejected | suspended
    const byStatus = (a) => {
      if (!query.status) return true;
      if (query.status === 'new') return Boolean(a.isNew);
      if (query.status === 'open') return OPEN_APPLICATION.includes(a.status);
      return a.status === query.status;
    };
    const list = applications(db).filter((a) => (!query.type || a.type === query.type) && byStatus(a) && matchesApp(query.q, a));
    return ok(paginate(list, query));
  }
  let m = /^\/admin\/applications\/([^/]+)\/(approve|reject)$/.exec(path);
  if (method === 'POST' && m) {
    const id = decodeURIComponent(m[1]);
    const app = (db.partnerApplications || []).find((a) => a.id === id); // store applications: mockShopApplications
    if (!app) return fail(404, 'NOT_FOUND', 'Application not found.');
    if (app.status !== 'pending') return fail(409, 'ALREADY_DECIDED', 'This application was already decided.');
    const applicant = db.users.find((u) => u.id === app.userId);
    if (m[2] === 'reject') {
      const reason = String(body.reason || '').trim();
      if (reason.length < 3 || reason.length > 300) return fail(400, 'VALIDATION_ERROR', 'Tell the applicant why (3–300 characters).', { fieldErrors: { reason: 'Tell the applicant why (3–300 characters).' } });
      app.status = 'rejected';
      app.reason = reason;
      applicant.approvalStatus = 'rejected';
      applicant.approvalNote = reason;
    } else {
      app.status = 'approved';
      applicant.approvalStatus = 'approved';
      applicant.approvalNote = null;
    }
    app.decidedAt = new Date().toISOString();
    notify(db, applicant.id, m[2] === 'reject' ? 'application_rejected' : 'application_approved', {
      title: m[2] === 'reject' ? 'Application not approved' : 'You’re approved',
      body: m[2] === 'reject' ? app.reason : 'You can start using Apna Mart now.',
      params: { reason: app.reason || '' },
      data: {},
    });
    app.decidedBy = user.id;
    await save();
    syncCatalog(db);
    return ok(applications(db).find((a) => a.id === id));
  }

  // ---- stores ----
  if (method === 'GET' && path === '/admin/stores') {
    let list = Object.values(STORE).map((s) => storeRow(db, s));
    if (query.status === 'active') list = list.filter((s) => s.isActive);
    if (query.status === 'inactive') list = list.filter((s) => !s.isActive);
    list = list.filter((s) => matches(query.q, s.name, s.address, s.owner?.name)).sort((a, b) => a.name.localeCompare(b.name));
    return ok(paginate(list, query));
  }
  m = /^\/admin\/stores\/([^/]+)(\/status)?$/.exec(path);
  if (m) {
    const s = STORE[decodeURIComponent(m[1])];
    if (!s) return fail(404, 'NOT_FOUND', 'Store not found.');
    if (method === 'GET' && !m[2]) {
      return ok({ ...storeRow(db, s), latitude: s.latitude, longitude: s.longitude, hoursLabel: s.hoursLabel, deactivateReason: db.storeOverrides?.[s.id]?.deactivateReason ?? null, recentOrders: db.orders.filter((o) => o.store.id === s.id).slice(0, 10).map((o) => orderRow(db, o)) });
    }
    if (method === 'POST' && m[2]) {
      const active = Boolean(body.active);
      const reason = String(body.reason || '').trim();
      if (!active && reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
      db.storeOverrides = db.storeOverrides || {};
      db.storeOverrides[s.id] = { ...(db.storeOverrides[s.id] || {}), isActive: active, deactivateReason: active ? null : reason };
      await save();
      syncCatalog(db);
      return ok(storeRow(db, STORE[s.id]));
    }
    return null;
  }

  // ---- people (customers, partners) ----
  if (method === 'GET' && (path === '/admin/customers' || path === '/admin/partners')) {
    const role = path === '/admin/customers' ? 'customer' : 'delivery';
    let list = db.users.filter((u) => u.role === role).map((u) => personRow(db, u));
    if (query.status === 'suspended') list = list.filter((p) => p.suspended);
    if (query.status === 'pending') list = list.filter((p) => p.approvalStatus === 'pending');
    if (query.status === 'active') list = list.filter((p) => !p.suspended && p.approvalStatus === 'approved');
    list = list.filter((p) => matches(query.q, p.name, p.username, p.phoneMasked)).sort((a, b) => a.name.localeCompare(b.name));
    return ok(paginate(list, query));
  }
  m = /^\/admin\/users\/([^/]+)(\/suspend)?$/.exec(path);
  if (m) {
    const u = db.users.find((x) => x.id === decodeURIComponent(m[1]));
    if (!u) return fail(404, 'NOT_FOUND', 'User not found.');
    if (method === 'GET' && !m[2]) {
      const recent = db.orders.filter((o) => o.userId === u.id || o.delivery?.partnerId === u.id).slice(0, 10).map((o) => orderRow(db, o));
      return ok({ ...personRow(db, u), recentOrders: recent });
    }
    if (method === 'POST' && m[2]) {
      if (u.role === 'admin') return fail(403, 'FORBIDDEN', 'Admin accounts can’t be suspended here.');
      const suspend = Boolean(body.suspended);
      const reason = String(body.reason || '').trim();
      if (suspend && reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
      u.suspended = suspend;
      u.suspendReason = suspend ? reason : null;
      if (suspend) {
        revokeSessions(db, u.id);
        if (db.partners?.[u.id]) db.partners[u.id].online = false;
      }
      await save();
      return ok(personRow(db, u));
    }
    return null;
  }

  // ---- orders ----
  if (method === 'GET' && path === '/admin/orders') {
    let list = db.orders;
    if (query.status && GROUPS[query.status]) list = list.filter((o) => GROUPS[query.status].includes(o.status));
    if (query.storeId) list = list.filter((o) => o.store.id === query.storeId);
    list = list.map((o) => orderRow(db, o)).filter((o) => matches(query.q, o.orderNumber, o.customerName, o.storeName));
    return ok(paginate(list, query));
  }
  m = /^\/admin\/orders\/([^/]+)(\/cancel)?$/.exec(path);
  if (m) {
    const o = db.orders.find((x) => x.id === decodeURIComponent(m[1]));
    if (!o) return fail(404, 'NOT_FOUND', 'Order not found.');
    if (method === 'GET' && !m[2]) return ok(orderDetail(db, o));
    if (method === 'POST' && m[2]) {
      if (!ADMIN_CANCELLABLE.includes(o.status)) return fail(409, 'CANNOT_CANCEL', 'Orders already picked up, delivered or closed can’t be cancelled.');
      const reason = String(body.reason || '').trim();
      if (reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
      o.status = 'cancelled';
      o.statusHistory.push({ status: 'cancelled', at: new Date().toISOString() });
      o.cancelReason = reason;
      o.cancelledBy = 'admin';
      notify(db, o.userId, 'order_cancelled_admin', { title: 'Order cancelled', body: reason, params: { number: o.orderNumber, reason }, data: { orderId: o.id } });
      o.canCancel = false;
      if (db.deliveryOtps) delete db.deliveryOtps[o.id];
      if (db.pickupOtps) delete db.pickupOtps[o.id];
      o.items.forEach((it) => {
        db.sold[it.storeProductId] = Math.max(0, (db.sold[it.storeProductId] || 0) - it.quantity);
        syncCatalog(db);
        const inv = INVENTORY.find((i) => i.id === it.storeProductId);
        recordStock(db, it.storeProductId, it.quantity, 'order_cancelled', { orderNumber: o.orderNumber, balance: inv?.availableQuantity });
      });
      await save();
      return ok(orderDetail(db, o));
    }
    return null;
  }

  // ---- catalogue (F10b): categories + product moderation ----
  const categoryRow = (c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    isActive: c.isActive !== false,
    isNew: Boolean(c.isNew),
    sortOrder: c.sortOrder,
    productCount: Object.values(PRODUCT).filter((p) => p.categoryId === c.id).length,
  });
  if (method === 'GET' && path === '/admin/categories') return ok(categoryList({ all: true }).map(categoryRow));
  if (method === 'POST' && path === '/admin/categories') {
    const name = String(body.name || '').trim();
    if (name.length < 2 || name.length > 40) return fail(400, 'VALIDATION_ERROR', 'Name must be 2–40 characters.', { fieldErrors: { name: 'Name must be 2–40 characters.' } });
    if (Object.values(CATEGORY).some((c) => c.name.toLowerCase() === name.toLowerCase())) return fail(409, 'DUPLICATE', 'A category with this name already exists.', { fieldErrors: { name: 'A category with this name already exists.' } });
    db.categorySeq = (db.categorySeq || 0) + 1;
    const id = `cat_c${db.categorySeq}`;
    db.extraCategories.push({ id, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, imageUrl: null, isNew: true, isActive: true, sortOrder: categoryList({ all: true }).length });
    await save();
    syncCatalog(db);
    return ok(categoryRow(CATEGORY[id]), 201);
  }
  let cm = /^\/admin\/categories\/([^/]+)(\/move)?$/.exec(path);
  if (cm) {
    const c = CATEGORY[decodeURIComponent(cm[1])];
    if (!c) return fail(404, 'NOT_FOUND', 'Category not found.');
    const o = (db.categoryOverrides[c.id] = { ...(db.categoryOverrides[c.id] || {}) });
    if (method === 'POST' && cm[2]) {
      const list = categoryList({ all: true });
      const i = list.findIndex((x) => x.id === c.id);
      const j = body.direction === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= list.length) return ok(list.map(categoryRow));
      [list[i], list[j]] = [list[j], list[i]];
      list.forEach((x, k) => {
        db.categoryOverrides[x.id] = { ...(db.categoryOverrides[x.id] || {}), sortOrder: k };
      });
    } else if (method === 'PATCH' && !cm[2]) {
      if ('name' in body) {
        const name = String(body.name || '').trim();
        if (name.length < 2 || name.length > 40) return fail(400, 'VALIDATION_ERROR', 'Name must be 2–40 characters.', { fieldErrors: { name: 'Name must be 2–40 characters.' } });
        o.name = name;
      }
      if ('isActive' in body) o.isActive = Boolean(body.isActive);
      if ('isNew' in body) o.isNew = Boolean(body.isNew);
    } else return null;
    await save();
    syncCatalog(db);
    return ok(categoryList({ all: true }).map(categoryRow));
  }

  if (method === 'GET' && path === '/admin/products') {
    let list = Object.values(PRODUCT).map((p) => {
      const invs = INVENTORY.filter((i) => i.productId === p.id);
      const block = (db.productBlocks || {})[p.id];
      return {
        productId: p.id,
        name: p.name,
        brand: p.brand,
        unitLabel: p.unitLabel,
        categoryId: p.categoryId,
        categoryName: CATEGORY[p.categoryId]?.name ?? '—',
        isCustom: Boolean(p.isCustom),
        storeName: p.isCustom ? STORE[invs[0]?.storeId]?.name ?? null : null,
        storesCount: invs.length,
        blocked: Boolean(block),
        blockReason: block?.reason ?? null,
      };
    });
    if (query.source === 'shop') list = list.filter((p) => p.isCustom);
    if (query.source === 'catalogue') list = list.filter((p) => !p.isCustom);
    if (query.status === 'blocked') list = list.filter((p) => p.blocked);
    list = list.filter((p) => matches(query.q, p.name, p.brand, p.storeName)).sort((a, b) => Number(b.isCustom) - Number(a.isCustom) || a.name.localeCompare(b.name));
    return ok(paginate(list, query));
  }
  const pm = /^\/admin\/products\/([^/]+)\/block$/.exec(path);
  if (method === 'POST' && pm) {
    const p = PRODUCT[decodeURIComponent(pm[1])];
    if (!p) return fail(404, 'NOT_FOUND', 'Product not found.');
    const reason = String(body.reason || '').trim();
    if (body.blocked && reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
    if (body.blocked) db.productBlocks[p.id] = { reason, at: new Date().toISOString(), by: user.id };
    else delete db.productBlocks[p.id];
    await save();
    syncCatalog(db);
    return ok({ productId: p.id, blocked: Boolean(body.blocked), blockReason: body.blocked ? reason : null });
  }

  // ---- settings & reports ----
  if (method === 'GET' && path === '/admin/settings') return ok({ ...settings, serviceRangeOptions: SERVICE_RANGE_OPTIONS });
  if (method === 'PATCH' && path === '/admin/settings') {
    const e = {};
    if ('commissionRate' in body && !(Number.isFinite(body.commissionRate) && body.commissionRate >= 0 && body.commissionRate <= 0.3)) e.commissionRate = 'Commission must be 0–30%.';
    if ('partnerPay' in body && !(Number.isInteger(body.partnerPay) && body.partnerPay >= 0 && body.partnerPay <= 200)) e.partnerPay = 'Payout must be ₹0–₹200.';
    if ('maxServiceRadiusMetres' in body && !SERVICE_RANGE_OPTIONS.includes(body.maxServiceRadiusMetres)) e.maxServiceRadiusMetres = 'Choose one of the service ranges.';
    if (Object.keys(e).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors: e });
    ['commissionRate', 'partnerPay', 'codEnabled', 'maxServiceRadiusMetres'].forEach((k) => {
      if (k in body) db.settings[k] = k === 'codEnabled' ? Boolean(body[k]) : body[k];
    });
    await save();
    syncCatalog(db); // a lower cap shrinks every larger store's area immediately
    return ok({ ...platformSettings(db), serviceRangeOptions: SERVICE_RANGE_OPTIONS });
  }

  if (method === 'GET' && path === '/admin/reports') {
    const to = query.to ? new Date(`${query.to}T23:59:59`) : new Date();
    const from = query.from ? new Date(`${query.from}T00:00:00`) : new Date(to.getTime() - 6 * 86400000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return fail(400, 'VALIDATION_ERROR', 'Choose a valid date range.');
    const inRange = db.orders.filter((o) => new Date(o.placedAt) >= from && new Date(o.placedAt) <= to);
    const done = inRange.filter((o) => GROUPS.completed.includes(o.status));
    const rate = settings.commissionRate;
    const byStore = {};
    done.forEach((o) => {
      const r = (byStore[o.store.id] = byStore[o.store.id] || { storeId: o.store.id, name: o.store.name, orders: 0, gmv: 0, commission: 0 });
      r.orders += 1;
      r.gmv += o.total;
      r.commission += Math.round(o.total * rate);
    });
    const byDay = {};
    inRange.forEach((o) => {
      const k = dateKey(new Date(o.placedAt));
      byDay[k] = byDay[k] || { date: k, orders: 0, gmv: 0 };
      byDay[k].orders += 1;
      if (GROUPS.completed.includes(o.status)) byDay[k].gmv += o.total;
    });
    return ok({
      from: dateKey(from),
      to: dateKey(to),
      orders: inRange.length,
      completed: done.length,
      cancelled: inRange.filter((o) => GROUPS.cancelled.includes(o.status)).length,
      gmv: done.reduce((n, o) => n + o.total, 0),
      commission: done.reduce((n, o) => n + Math.round(o.total * rate), 0),
      partnerPayouts: done.reduce((n, o) => n + (o.delivery?.earning || 0), 0),
      commissionRate: rate,
      byStore: Object.values(byStore).sort((a, b) => b.gmv - a.gmv),
      byDay: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
    });
  }

  return null;
}

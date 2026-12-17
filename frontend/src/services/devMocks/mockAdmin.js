// DEV-ONLY fake /admin endpoints (docs/API_CONTRACT_DRAFT.md, F10).
// Applies the rules the real backend must apply: admin role only; approving a store application
// creates the store (closed, pickup-only until the shop sets it up) and links it to the owner;
// rejecting needs a reason the applicant sees; suspending signs the user out everywhere;
// deactivated stores disappear for customers; admin cancel restores stock; settings feed the
// commission and partner payout used everywhere else.
import { fail, load, maskPhone, ok, save, userFromAuth } from './mockAuth';
import { notify } from './mockNotify';
import { CATEGORY, INVENTORY, PRODUCT, SERVICE_RANGE_OPTIONS, STORE, categoryList, homeBanners, onePerProduct, platformSettings, syncCatalog } from './mockCatalog';
import { handleAdminCatalogue, isFirstSize } from './mockAdminCatalogue';
import { realOrders, refundIfPaid, releaseStock } from './mockPayments';
import { deliveryView } from './mockOrders';
import { adminStoreApplication, handleAdminStoreApplications } from './mockShopApplications';
import { handleAdminServiceRange, pendingRangeRequests } from './mockServiceRange';

const GROUPS = {
  active: ['placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery'],
  completed: ['delivered', 'collected'],
  cancelled: ['cancelled', 'rejected'],
};
const ADMIN_CANCELLABLE = ['placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned'];
const OPEN_APPLICATION = ['pending', 'under_review'];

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
  const orders = realOrders(db).filter((o) => o.store.id === s.id);
  return {
    id: s.id,
    name: s.name,
    category: s.category,
    address: s.address,
    isActive: db.storeOverrides?.[s.id]?.isActive !== false, // the admin's own switch
    isLive: s.isActive !== false, // … and the shopkeeper is not suspended
    isOpen: Boolean(s.isOpen),
    availability: s.availability,
    serviceRadiusMetres: s.serviceRadiusMetres,
    effectiveRadiusMetres: s.radiusMetres,
    owner: owner ? { id: owner.id, name: owner.fullName, phoneMasked: maskPhone(owner.phone), suspended: Boolean(owner.suspended) } : null,
    orders: orders.length,
    gmv: orders.filter((o) => GROUPS.completed.includes(o.status)).reduce((n, o) => n + o.total, 0),
    products: onePerProduct(INVENTORY.filter((i) => i.storeId === s.id && !i.deleted)).length,
  };
}

const statusOf = (u) => (u.suspended ? 'suspended' : u.approvalStatus === 'approved' || !u.approvalStatus ? 'active' : u.approvalStatus);
/** The orders a person took part in: placed, sold or delivered. */
const ordersOf = (db, u) => realOrders(db).filter((o) => (u.role === 'delivery' ? o.delivery?.partnerId === u.id : u.role === 'shopkeeper' ? o.store.id === u.storeId : o.userId === u.id));

function personRow(db, u) {
  const orders = ordersOf(db, u);
  const p = (db.partners || {})[u.id];
  const st = u.role === 'shopkeeper' && STORE[u.storeId] ? storeRow(db, STORE[u.storeId]) : null;
  const busy = u.role === 'delivery' && orders.some((o) => ['assigned', 'picked_up', 'out_for_delivery'].includes(o.status));
  return {
    id: u.id,
    name: u.fullName,
    username: u.username,
    phoneMasked: maskPhone(u.phone),
    role: u.role,
    status: statusOf(u),
    approvalStatus: u.approvalStatus,
    suspended: Boolean(u.suspended),
    suspendReason: u.suspendReason ?? null,
    createdAt: u.createdAt ?? null,
    orders: orders.length,
    spent: orders.filter((o) => GROUPS.completed.includes(o.status)).reduce((n, o) => n + o.total, 0),
    vehicle: p?.vehicle ?? null,
    online: p ? Boolean(p.online) : null,
    deliveries: orders.filter((o) => o.status === 'delivered').length,
    deliveryState: u.role !== 'delivery' ? null : statusOf(u) !== 'active' ? 'not_eligible' : busy ? 'delivering' : p?.online && p.location ? 'available' : 'offline',
    store: st && { ...st, hoursLabel: STORE[u.storeId].hoursLabel, sales: st.gmv },
  };
}

function personDetail(db, u) {
  const orders = ordersOf(db, u);
  return {
    ...personRow(db, u),
    phone: u.phone,
    phoneVerified: Boolean(u.phoneVerified),
    email: u.email ?? null,
    lastLoginAt: u.lastLoginAt ?? null,
    statusReason: u.suspendReason ?? null,
    activity: u.role === 'customer' ? { lastOrderAt: orders[0]?.placedAt ?? null, cancelledOrders: orders.filter((o) => o.status === 'cancelled').length, savedAddresses: (db.addresses || []).filter((x) => x.userId === u.id).length } : null,
    application: null,
    history: (db.statusHistory || []).filter((h) => h.userId === u.id),
    recentOrders: orders.slice(0, 10).map((o) => orderRow(db, o)),
    openOrders: u.suspended && u.role !== 'customer' ? orders.filter((o) => GROUPS.active.includes(o.status)).map((o) => orderRow(db, o)) : [],
  };
}

function cancelByAdmin(db, o, reason) {
  o.status = 'cancelled';
  o.statusHistory.push({ status: 'cancelled', at: new Date().toISOString() });
  o.cancelReason = reason;
  o.cancelledBy = 'admin';
  o.canCancel = false;
  notify(db, o.userId, 'order_cancelled_admin', { title: 'Order cancelled', body: reason, params: { number: o.orderNumber, reason }, data: { orderId: o.id } });
  if (db.deliveryOtps) delete db.deliveryOtps[o.id];
  if (db.pickupOtps) delete db.pickupOtps[o.id];
  refundIfPaid(o);
  releaseStock(db, o);
}

/** What suspending does besides signing the person out (the backend's rules, see accounts.js there). */
function applySuspension(db, u) {
  if (u.role === 'shopkeeper') {
    ordersOf(db, u)
      .filter((o) => o.status === 'placed')
      .forEach((o) => cancelByAdmin(db, o, 'The store is not available on Apna Mart right now.'));
  }
  if (u.role === 'delivery') {
    const waiting = ordersOf(db, u).find((o) => o.status === 'assigned');
    if (waiting) {
      delete waiting.delivery;
      waiting.status = 'ready'; // back to the offer pool
      waiting.statusHistory.push({ status: 'ready', at: new Date().toISOString() });
    }
    if (db.partners?.[u.id]) Object.assign(db.partners[u.id], { online: false, location: null });
  }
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
    const queue = applications(db).filter((a) => OPEN_APPLICATION.includes(a.status));
    const people = db.users.filter((u) => u.role !== 'admin');
    const accounts = (role, ...statuses) => people.filter((u) => u.role === role && (!statuses.length || statuses.includes(statusOf(u)))).length;
    const stores = Object.values(STORE).map((s) => storeRow(db, s));
    const liveStores = stores.filter((s) => s.isLive).length;
    const products = Object.values(PRODUCT).filter((p) => !p.removed && isFirstSize(p));
    const banners = homeBanners(db);
    return ok({
      stats: {
        users: { total: people.length, active: people.filter((u) => statusOf(u) === 'active').length, suspended: people.filter((u) => u.suspended).length },
        customers: accounts('customer'),
        shopkeepers: accounts('shopkeeper', 'active', 'suspended'),
        stores: { total: stores.length, active: liveStores, suspended: stores.length - liveStores },
        partners: { total: accounts('delivery', 'active', 'suspended'), active: accounts('delivery', 'active') },
        products: { total: products.length, blocked: products.filter((p) => db.productBlocks[p.id]).length },
        banners: { total: banners.length, active: banners.filter((b) => b.isActive !== false).length },
      },
      pending: { stores: queue.filter((a) => a.type === 'store').length, partners: queue.filter((a) => a.type === 'partner').length, rangeRequests: pendingRangeRequests(db) },
      queue: queue.slice(0, 10),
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
    if (query.status === 'active') list = list.filter((s) => s.isLive);
    if (query.status === 'inactive') list = list.filter((s) => !s.isLive);
    list = list.filter((s) => matches(query.q, s.name, s.address, s.owner?.name)).sort((a, b) => a.name.localeCompare(b.name));
    return ok(paginate(list, query));
  }
  m = /^\/admin\/stores\/([^/]+)(\/status)?$/.exec(path);
  if (m) {
    const s = STORE[decodeURIComponent(m[1])];
    if (!s) return fail(404, 'NOT_FOUND', 'Store not found.');
    if (method === 'GET' && !m[2]) {
      return ok({ ...storeRow(db, s), latitude: s.latitude, longitude: s.longitude, hoursLabel: s.hoursLabel, deactivateReason: db.storeOverrides?.[s.id]?.deactivateReason ?? null, recentOrders: realOrders(db).filter((o) => o.store.id === s.id).slice(0, 10).map((o) => orderRow(db, o)) });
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
  const role = { '/admin/customers': 'customer', '/admin/partners': 'delivery', '/admin/shopkeepers': 'shopkeeper' }[path];
  if (method === 'GET' && role) {
    const digits = String(query.q || '').replace(/\D/g, '');
    const list = db.users
      .filter((u) => u.role === role && (!query.status || statusOf(u) === query.status))
      .filter((u) => matches(query.q, u.fullName, u.username, STORE[u.storeId]?.name) || (digits.length >= 3 && u.phone.includes(digits)))
      .map((u) => personRow(db, u))
      .sort((a, b) => (query.sort === 'newest' ? String(b.createdAt || '').localeCompare(String(a.createdAt || '')) : 0) || a.name.localeCompare(b.name));
    return ok(paginate(list, query));
  }
  m = /^\/admin\/users\/([^/]+)(?:\/(suspend|orders))?$/.exec(path);
  if (m) {
    const u = db.users.find((x) => x.id === decodeURIComponent(m[1]));
    if (!u) return fail(404, 'NOT_FOUND', 'User not found.');
    if (method === 'GET' && !m[2]) return ok(personDetail(db, u));
    if (method === 'GET' && m[2] === 'orders') return ok(paginate(ordersOf(db, u).map((o) => orderRow(db, o)), query));
    if (method === 'POST' && m[2] === 'suspend') {
      if (u.role === 'admin') return fail(403, 'FORBIDDEN', 'Admin accounts can’t be suspended here.');
      const suspend = Boolean(body.suspended);
      const before = statusOf(u);
      if (before === (suspend ? 'suspended' : 'active')) return ok(personDetail(db, u));
      if (!['active', 'suspended'].includes(before)) return fail(409, 'INVALID_STATUS', 'Only approved accounts can be suspended or reactivated. Decide the application first.');
      const reason = String(body.reason || '').trim();
      if (suspend && reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
      u.suspended = suspend;
      u.suspendReason = suspend ? reason : null;
      db.statusHistory = db.statusHistory || [];
      db.statusHistory.unshift({ id: `h${db.statusHistory.length + 1}`, userId: u.id, from: before, to: statusOf(u), reason: reason || null, at: new Date().toISOString(), by: user.fullName });
      if (suspend) {
        revokeSessions(db, u.id);
        applySuspension(db, u);
      }
      syncCatalog(db);
      await save();
      return ok(personDetail(db, u));
    }
    return null;
  }

  // ---- one order (the live list was removed from the admin panel) ----
  m = /^\/admin\/orders\/([^/]+)(\/cancel)?$/.exec(path);
  if (m) {
    const o = db.orders.find((x) => x.id === decodeURIComponent(m[1]));
    if (!o) return fail(404, 'NOT_FOUND', 'Order not found.');
    if (method === 'GET' && !m[2]) return ok(orderDetail(db, o));
    if (method === 'POST' && m[2]) {
      if (!ADMIN_CANCELLABLE.includes(o.status)) return fail(409, 'CANNOT_CANCEL', 'Orders already picked up, delivered or closed can’t be cancelled.');
      const reason = String(body.reason || '').trim();
      if (reason.length < 3) return fail(400, 'VALIDATION_ERROR', 'Give a reason (3–300 characters).', { fieldErrors: { reason: 'Give a reason (3–300 characters).' } });
      cancelByAdmin(db, o, reason);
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
    productCount: Object.values(PRODUCT).filter((p) => p.categoryId === c.id && !p.removed && isFirstSize(p)).length,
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

  const catalogue = await handleAdminCatalogue(user, method, path, { body, query }, paginate);
  if (catalogue) return catalogue;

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
    const inRange = realOrders(db).filter((o) => new Date(o.placedAt) >= from && new Date(o.placedAt) <= to);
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

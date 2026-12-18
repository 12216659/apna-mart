// DEV-ONLY fake shop-application endpoints (docs/API_CONTRACT_DRAFT.md §Shop applications).
// The rules here are the ones the real backend must apply:
// - an applicant never chooses a username or password; the application carries no credentials;
// - the mobile number is proven by OTP before the application reaches the admin queue;
// - status is only readable after an OTP on the applicant's number (short-lived status token);
// - only an admin approves; approval needs a unique admin-chosen username and creates the account
//   with a CSPRNG temporary password (hash only stored) that must be changed at first login;
// - the temporary password leaves the server once: in the approve/reset response to the admin and
//   by SMS to the applicant. It is never logged (except the dev SMS stand-in) or returned again.
import { fail, issueTemporaryPassword, maskPhone, ok, PHONE_RE, randomIdFor, registerVerifyHandler, save, sendSms, startVerification, USERNAME_RE } from './mockAuth';
import { notify } from './mockNotify';
import { platformSettings, SERVICE_RANGE_OPTIONS, syncCatalog } from './mockCatalog';
import { gstinProblem } from '../../utils/gstin';
import { INDIAN_STATES } from '../../utils/indianPlaces';

export const SHOP_CATEGORY_CODES = ['grocery', 'supermarket', 'general', 'fruits_veg', 'dairy', 'bakery', 'meat_fish', 'pharmacy'];
export const CATEGORY_LABEL = { grocery: 'Grocery', supermarket: 'Supermarket', general: 'General store', fruits_veg: 'Fruits & vegetables', dairy: 'Dairy', bakery: 'Bakery', meat_fish: 'Meat & fish', pharmacy: 'Pharmacy' };
const OPEN = ['pending', 'under_review'];
const STATUS_TOKEN_TTL_MS = 30 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PINCODE_RE = /^[1-9]\d{5}$/;
const FSSAI_RE = /^\d{14}$/;
const LETTERS = /^[\p{L}\p{M} ]+$/u;
const STORE_NAME_CHARS = /^[\p{L}\p{M}\p{N} .,&'’()\-/#@+]+$/u;
const CITY_CHARS = /^[\p{L}\p{M} .'’()-]+$/u;

/** Store types of an application: a list now; one `category` in applications sent before that. */
const categoriesOf = (store) => (Array.isArray(store.categories) ? store.categories : [store.category].filter(Boolean));
const categoryLabelOf = (store) => categoriesOf(store).map((c) => CATEGORY_LABEL[c] || c).join(', ');

const nowIso = () => new Date().toISOString();
const text = (v) => String(v ?? '').trim();
const apps = (db) => (db.storeApplications = db.storeApplications || []);

function reference() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  for (let i = 0; i < 6; i += 1) r += abc[Math.floor(Math.random() * abc.length)];
  return `AMS-${r}`;
}

/** Older (F7) applications were tied to a pre-created user; newer ones carry the applicant inline. */
export function applicantOf(db, a) {
  if (a.applicant) return a.applicant;
  const u = db.users.find((x) => x.id === a.userId);
  return { fullName: u?.fullName ?? '', phone: u?.phone ?? '', email: u?.email ?? null };
}

/** What the admin and the applicant see as the status. `suspended` = approved account, now suspended. */
export function displayStatus(db, a) {
  if (a.status === 'approved') {
    const u = db.users.find((x) => x.id === a.userId);
    if (u?.suspended) return 'suspended';
  }
  return a.status;
}

export function serviceRangeOptions(db) {
  const max = platformSettings(db).maxServiceRadiusMetres;
  return { options: SERVICE_RANGE_OPTIONS.map((metres) => ({ metres, allowed: metres <= max })), maxMetres: max, defaultMetres: Math.min(500, max) };
}

// ---------------------------------------------------------------- applicant side

function validateApplication(db, body) {
  const e = {};
  const st = body.store || {};
  const biz = body.business || {};
  const max = platformSettings(db).maxServiceRadiusMetres;
  const between = (v, min, most) => text(v).length >= min && text(v).length <= most;
  const types = st.categories;
  if (!between(body.fullName, 2, 20)) e.fullName = 'Enter your full name (2–20 characters).';
  else if (!LETTERS.test(text(body.fullName))) e.fullName = 'Use letters and spaces only.';
  if (!PHONE_RE.test(body.phone || '')) e.phone = 'Enter a valid mobile number.';
  if (text(body.email) && !EMAIL_RE.test(text(body.email))) e.email = 'Enter a valid email address.';
  if (!between(st.name, 2, 30)) e.storeName = 'Store name must be 2–30 characters.';
  else if (!STORE_NAME_CHARS.test(text(st.name))) e.storeName = "Use letters, numbers, spaces and . , & ' - ( ) / # @ + only.";
  if (!Array.isArray(types) || !types.length || !types.every((c) => SHOP_CATEGORY_CODES.includes(c)) || new Set(types).size !== types.length) e.storeCategories = 'Choose at least one store type, each once.';
  if (!INDIAN_STATES.includes(st.state)) e.state = 'Select your state.';
  if (!between(st.city, 2, 40) || !CITY_CHARS.test(text(st.city))) e.city = 'Enter your city (2–40 letters).';
  if (!between(st.area, 2, 40)) e.area = 'Enter your area or locality (2–40 characters).';
  if (!between(st.addressLine1, 3, 30)) e.addressLine1 = 'Enter address line 1 (3–30 characters).';
  if (text(st.addressLine2).length > 30) e.addressLine2 = 'Address line 2 can be at most 30 characters.';
  if (!PINCODE_RE.test(text(st.pincode))) e.pincode = 'Enter a valid 6-digit PIN code.';
  if (!Number.isFinite(st.latitude) || !Number.isFinite(st.longitude) || Math.abs(st.latitude) > 90 || Math.abs(st.longitude) > 180) e.storeLocation = 'Pin your store on the map.';
  if (!SERVICE_RANGE_OPTIONS.includes(st.serviceRadiusMetres)) e.serviceRadius = 'Choose a service range.';
  else if (st.serviceRadiusMetres > max) e.serviceRadius = `Apna Mart currently allows up to ${max >= 1000 ? `${max / 1000} km` : `${max} m`}.`;
  const gstin = text(biz.gstin) && gstinProblem(text(biz.gstin).toUpperCase());
  if (gstin) e.gstin = gstin === 'format' ? 'Enter a valid 15-character GSTIN.' : 'This GSTIN is not valid. Please check each character.';
  if (text(biz.fssai) && !FSSAI_RE.test(text(biz.fssai))) e.fssai = 'Enter the 14-digit FSSAI licence number.';
  return e;
}

async function submit(db, body) {
  const fieldErrors = validateApplication(db, body);
  if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
  if (db.users.some((u) => u.phone === body.phone)) {
    const msg = 'This mobile number already has an Apna Mart account. Please log in instead.';
    return fail(409, 'PHONE_EXISTS', msg, { fieldErrors: { phone: msg } });
  }
  if (apps(db).some((a) => applicantOf(db, a).phone === body.phone && OPEN.includes(a.status))) {
    const msg = 'You have already applied with this number. Check your application status instead.';
    return fail(409, 'APPLICATION_EXISTS', msg, { fieldErrors: { phone: msg } });
  }
  // An earlier unfinished attempt (number never verified) is replaced.
  db.storeApplications = apps(db).filter((a) => !(a.status === 'unverified' && a.applicant?.phone === body.phone));
  const st = body.store;
  const biz = body.business || {};
  const app = {
    id: randomIdFor('app'),
    reference: reference(),
    status: 'unverified', // becomes 'pending' once the OTP is verified
    createdAt: nowIso(),
    submittedAt: null,
    applicant: { fullName: text(body.fullName), phone: body.phone, email: text(body.email) || null },
    store: {
      name: text(st.name),
      categories: st.categories,
      category: st.categories[0], // first type, for readers of the older one-type shape
      addressLine1: text(st.addressLine1),
      addressLine2: text(st.addressLine2) || null,
      area: text(st.area),
      address: [text(st.addressLine1), text(st.addressLine2), text(st.area)].filter(Boolean).join(', '),
      state: st.state,
      city: text(st.city),
      pincode: text(st.pincode),
      latitude: st.latitude,
      longitude: st.longitude,
      serviceRadiusMetres: st.serviceRadiusMetres,
    },
    business: { gstin: text(biz.gstin).toUpperCase() || null, fssai: text(biz.fssai) || null },
    infoRequests: [],
    viewedAt: null,
  };
  db.storeApplications.push(app);
  const otp = startVerification({ userId: null, applicationId: app.id, phone: body.phone, purpose: 'application' });
  await save();
  return ok({ ...otp, applicationReference: app.reference }, 201);
}

function issueStatusToken(db, applicationId) {
  db.applicationTokens = db.applicationTokens || {};
  const now = Date.now();
  Object.keys(db.applicationTokens).forEach((k) => db.applicationTokens[k].exp < now && delete db.applicationTokens[k]);
  const token = randomIdFor('ast');
  db.applicationTokens[token] = { applicationId, exp: now + STATUS_TOKEN_TTL_MS };
  return token;
}

function fromToken(db, token) {
  const rec = (db.applicationTokens || {})[token];
  if (!rec || rec.exp < Date.now()) return null;
  return apps(db).find((a) => a.id === rec.applicationId) || null;
}

/** The applicant's own view. Never contains credentials. */
export function applicantView(db, a) {
  const openInfo = [...(a.infoRequests || [])].reverse().find((r) => !r.response) || null;
  const user = a.userId ? db.users.find((u) => u.id === a.userId) : null;
  return {
    reference: a.reference ?? a.id,
    status: displayStatus(db, a),
    submittedAt: a.submittedAt,
    decidedAt: a.decidedAt ?? null,
    rejectionReason: a.status === 'rejected' ? a.reason ?? null : null,
    applicant: { fullName: applicantOf(db, a).fullName, phoneMasked: maskPhone(applicantOf(db, a).phone) },
    store: { name: a.store.name, address: a.store.address, city: a.store.city ?? null, serviceRadiusMetres: a.store.serviceRadiusMetres ?? null },
    infoRequest: openInfo ? { id: openInfo.id, message: openInfo.message, requestedAt: openInfo.at } : null,
    // After approval the applicant may see their username (the password went by SMS, once).
    username: a.status === 'approved' ? user?.username ?? null : null,
    credentialsSentAt: a.status === 'approved' ? a.credentialsSentAt ?? null : null,
  };
}

registerVerifyHandler('application', async (db, v) => {
  const a = apps(db).find((x) => x.id === v.applicationId);
  if (!a) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
  if (a.status === 'unverified') {
    a.status = 'pending';
    a.submittedAt = nowIso();
  }
  return ok({ application: applicantView(db, a), statusToken: issueStatusToken(db, a.id) });
});

registerVerifyHandler('application_status', async (db, v) => {
  const a = [...apps(db)].reverse().find((x) => x.status !== 'unverified' && applicantOf(db, x).phone === v.phone);
  return ok({ application: a ? applicantView(db, a) : null, statusToken: a ? issueStatusToken(db, a.id) : null });
});

export async function handleShopApplications(db, method, path, body) {
  if (method === 'GET' && path === '/shopkeeper/service-range-options') return ok(serviceRangeOptions(db));
  if (method === 'POST' && path === '/shopkeeper/applications') return submit(db, body);
  if (method === 'POST' && path === '/shopkeeper/applications/status-lookup') {
    if (!PHONE_RE.test(body.phone || '')) return fail(400, 'VALIDATION_ERROR', 'Enter a valid mobile number.', { fieldErrors: { phone: 'Enter a valid mobile number.' } });
    // Same response whether or not an application exists (no enumeration).
    const otp = startVerification({ userId: null, phone: body.phone, purpose: 'application_status' });
    await save();
    return ok(otp);
  }
  if (method === 'POST' && path === '/shopkeeper/applications/status') {
    const a = fromToken(db, body.statusToken);
    if (!a) return fail(401, 'STATUS_TOKEN_EXPIRED', 'Please verify your mobile number again to see your application.');
    return ok(applicantView(db, a));
  }
  if (method === 'POST' && path === '/shopkeeper/applications/respond') {
    const a = fromToken(db, body.statusToken);
    if (!a) return fail(401, 'STATUS_TOKEN_EXPIRED', 'Please verify your mobile number again to see your application.');
    const req = [...(a.infoRequests || [])].reverse().find((r) => !r.response);
    if (!req || !OPEN.includes(a.status)) return fail(409, 'NO_INFO_REQUESTED', 'Apna Mart has not asked for anything more right now.');
    const message = text(body.message);
    if (message.length < 3 || message.length > 1000) return fail(400, 'VALIDATION_ERROR', 'Write your reply (3–1000 characters).', { fieldErrors: { message: 'Write your reply (3–1000 characters).' } });
    req.response = message;
    req.respondedAt = nowIso();
    await save();
    return ok(applicantView(db, a));
  }
  return null;
}

// ---------------------------------------------------------------- admin side

/** Row/detail for the admin console. `full` adds the unmasked contact details and history. */
export function adminStoreApplication(db, a, { full = false } = {}) {
  const who = applicantOf(db, a);
  const user = a.userId ? db.users.find((u) => u.id === a.userId) : null;
  const openInfo = [...(a.infoRequests || [])].reverse().find((r) => !r.response) || null;
  const row = {
    id: a.id,
    type: 'store',
    reference: a.reference ?? a.id,
    status: displayStatus(db, a),
    isNew: a.status === 'pending' && !a.viewedAt,
    submittedAt: a.submittedAt,
    decidedAt: a.decidedAt ?? null,
    reason: a.reason ?? null,
    awaitingApplicant: Boolean(openInfo),
    applicant: { id: user?.id ?? null, name: who.fullName, phoneMasked: maskPhone(who.phone), username: user?.username ?? null },
    store: { ...a.store, categories: categoriesOf(a.store), categoryLabel: categoryLabelOf(a.store) },
    storeId: a.storeId ?? null,
  };
  if (!full) return row;
  return {
    ...row,
    applicant: { ...row.applicant, phone: who.phone, email: who.email ?? null },
    business: a.business ?? { gstin: null, fssai: null },
    documents: [], // uploads are not supported yet (no file storage in the dev mock)
    infoRequests: (a.infoRequests || []).map((r) => ({ id: r.id, message: r.message, requestedAt: r.at, response: r.response ?? null, respondedAt: r.respondedAt ?? null })),
    reviewStartedAt: a.reviewStartedAt ?? null,
    credentialsSentAt: a.credentialsSentAt ?? null,
    account: user ? { id: user.id, username: user.username, suspended: Boolean(user.suspended), mustChangePassword: Boolean(user.mustChangePassword) } : null,
  };
}

function usernameProblem(db, username, exceptUserId = null) {
  if (!USERNAME_RE.test(username)) return ['VALIDATION_ERROR', 'Use 3–20 lowercase letters, numbers or _ (start with a letter).'];
  if (db.users.some((u) => u.username === username && u.id !== exceptUserId)) return ['USERNAME_TAKEN', 'This username is already in use. Choose another.'];
  return null;
}

const ALL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

async function approve(db, admin, a, body) {
  const username = text(body.username).toLowerCase();
  const problem = usernameProblem(db, username, a.userId ?? null);
  if (problem) return fail(problem[0] === 'USERNAME_TAKEN' ? 409 : 400, problem[0], problem[1], { fieldErrors: { username: problem[1] } });
  const who = applicantOf(db, a);
  if (!a.userId && db.users.some((u) => u.phone === who.phone)) return fail(409, 'PHONE_EXISTS', 'Another account already uses this mobile number.');

  db.storeSeq = (db.storeSeq || 100) + 1;
  const storeId = `st_${db.storeSeq}`;
  const s = a.store;
  db.extraStores = db.extraStores || [];
  db.extraStores.push({
    id: storeId,
    name: s.name,
    category: categoryLabelOf(s),
    latitude: s.latitude,
    longitude: s.longitude,
    isOpen: false, // the shop opens it from their dashboard once set up
    address: s.address,
    state: s.state ?? null,
    city: s.city ?? null,
    pincode: s.pincode ?? null,
    serviceRadiusMetres: s.serviceRadiusMetres ?? 500,
    hours: ALL_DAYS.map((day) => ({ day, open: '09:00', close: '21:00' })),
    hoursLabel: '9:00 AM – 9:00 PM',
    minOrderAmount: 0,
    delivery: { available: false, fee: 0, feeLabel: 'Free delivery', description: '' },
    pickup: { available: true, fee: 0, instructions: '' },
  });

  let user = a.userId ? db.users.find((u) => u.id === a.userId) : null;
  if (!user) {
    user = { id: randomIdFor('usr'), fullName: who.fullName, phone: who.phone, phoneVerified: true, email: who.email ?? null, avatarUrl: null, role: 'shopkeeper' };
    db.users.push(user);
    a.userId = user.id;
  }
  Object.assign(user, { username, approvalStatus: 'approved', approvalNote: null, storeId, suspended: false });
  const { temporaryPassword, expiresAt } = await issueTemporaryPassword(user);
  sendSms(who.phone, `Apna Mart: your store "${s.name}" is approved. Username: ${username}. Temporary password: ${temporaryPassword} (valid 72 h). You will set your own password at first login.`);

  Object.assign(a, { status: 'approved', reason: null, storeId, decidedAt: nowIso(), decidedBy: admin.id, credentialsSentAt: nowIso() });
  notify(db, user.id, 'application_approved', { title: 'You’re approved', body: 'You can start using Apna Mart now.', params: { reason: '' }, data: {} });
  await save();
  syncCatalog(db);
  return ok({
    application: adminStoreApplication(db, a, { full: true }),
    // Shown to the admin once, to hand over if the SMS does not arrive. Never returned again.
    credentials: { username, temporaryPassword, expiresAt, sentTo: maskPhone(who.phone), channel: 'sms' },
  });
}

/**
 * Store-application routes for the admin console. Returns null for anything it doesn't own
 * (partner applications stay in mockAdmin).
 */
export async function handleAdminStoreApplications(db, admin, method, path, body, query) {
  if (method === 'GET' && path === '/admin/usernames/available') {
    const username = text(query.username).toLowerCase();
    const problem = usernameProblem(db, username, query.exceptUserId || null);
    return ok({ username, available: !problem, reason: problem ? problem[1] : null });
  }

  let m = /^\/admin\/users\/([^/]+)\/reset-access$/.exec(path);
  if (method === 'POST' && m) {
    const u = db.users.find((x) => x.id === decodeURIComponent(m[1]));
    if (!u) return fail(404, 'NOT_FOUND', 'User not found.');
    if (u.role !== 'shopkeeper' || u.approvalStatus !== 'approved') return fail(409, 'NOT_ALLOWED', 'Access can only be reset for approved shopkeepers.');
    const { temporaryPassword, expiresAt } = await issueTemporaryPassword(u);
    sendSms(u.phone, `Apna Mart: your login was reset. Username: ${u.username}. Temporary password: ${temporaryPassword} (valid 72 h). Set a new password when you log in.`);
    await save();
    return ok({ credentials: { username: u.username, temporaryPassword, expiresAt, sentTo: maskPhone(u.phone), channel: 'sms' } });
  }

  m = /^\/admin\/applications\/([^/]+)(?:\/(review|request-info|approve|reject))?$/.exec(path);
  if (!m) return null;
  const a = apps(db).find((x) => x.id === decodeURIComponent(m[1]) && x.status !== 'unverified');
  if (!a) return null; // not a store application → partner handling in mockAdmin
  const action = m[2];

  if (method === 'GET' && !action) {
    if (!a.viewedAt) {
      a.viewedAt = nowIso();
      await save();
    }
    return ok(adminStoreApplication(db, a, { full: true }));
  }
  if (method !== 'POST' || !action) return null;
  if (!OPEN.includes(a.status)) return fail(409, 'ALREADY_DECIDED', 'This application was already decided.');

  if (action === 'review') {
    a.status = 'under_review';
    a.reviewStartedAt = a.reviewStartedAt || nowIso();
    a.viewedAt = a.viewedAt || nowIso();
    await save();
    return ok(adminStoreApplication(db, a, { full: true }));
  }
  if (action === 'request-info') {
    const message = text(body.message);
    if (message.length < 5 || message.length > 500) return fail(400, 'VALIDATION_ERROR', 'Say what you need (5–500 characters).', { fieldErrors: { message: 'Say what you need (5–500 characters).' } });
    a.status = 'under_review';
    a.reviewStartedAt = a.reviewStartedAt || nowIso();
    a.infoRequests = a.infoRequests || [];
    a.infoRequests.push({ id: randomIdFor('inf'), message, at: nowIso(), by: admin.id });
    sendSms(applicantOf(db, a).phone, `Apna Mart needs more information about your store application ${a.reference ?? ''}. Open the app → Check application status to reply.`);
    await save();
    return ok(adminStoreApplication(db, a, { full: true }));
  }
  if (action === 'reject') {
    const reason = text(body.reason);
    if (reason.length < 3 || reason.length > 300) return fail(400, 'VALIDATION_ERROR', 'Tell the applicant why (3–300 characters).', { fieldErrors: { reason: 'Tell the applicant why (3–300 characters).' } });
    Object.assign(a, { status: 'rejected', reason, decidedAt: nowIso(), decidedBy: admin.id });
    const legacyUser = a.userId ? db.users.find((u) => u.id === a.userId) : null;
    if (legacyUser) Object.assign(legacyUser, { approvalStatus: 'rejected', approvalNote: reason });
    sendSms(applicantOf(db, a).phone, `Apna Mart: your store application ${a.reference ?? ''} was not approved. Reason: ${reason}`);
    if (legacyUser) notify(db, legacyUser.id, 'application_rejected', { title: 'Application not approved', body: reason, params: { reason }, data: {} });
    await save();
    return ok(adminStoreApplication(db, a, { full: true }));
  }
  return approve(db, admin, a, body);
}

// Applications to join: shops (apply → OTP → review → approval creates the account and the store) and
// delivery partners (approve / reject the pending account).
// An applicant never chooses credentials; approval creates a temporary password that must be changed at
// first login and leaves the server once: in the admin's response and by SMS.
import { PHONE_RE, USERNAME_RE, audit, fail, invalid, invalidField, iso, json, like, maskPhone, newId, notFound, ok, paged, paging, params, pick, randomHex, settings, sha256, text } from './lib.js';
import { issueTemporaryPassword, onVerified, sendSms, startPhoneVerification, startVerification } from './auth.js';
import { DAYS, SERVICE_RANGE_OPTIONS } from './catalog.js';
import { notify } from './notifications.js';
import { gstinProblem, INDIAN_STATES } from './places.js';
import { formatRange, rangeOptions } from './range.js';
import { createUser } from './session.js';

const CATEGORY_LABEL = { grocery: 'Grocery', supermarket: 'Supermarket', general: 'General store', fruits_veg: 'Fruits & vegetables', dairy: 'Dairy', bakery: 'Bakery', meat_fish: 'Meat & fish', pharmacy: 'Pharmacy' };
export const OPEN = ['pending', 'under_review'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PINCODE_RE = /^[1-9]\d{5}$/;
const FSSAI_RE = /^\d{14}$/;
// Seller registration limits (the app applies the same ones: frontend/src/validation/shopSchemas.js).
const LETTERS = /^[\p{L}\p{M} ]+$/u;
const STORE_NAME_CHARS = /^[\p{L}\p{M}\p{N} .,&'’()\-/#@+]+$/u;
const CITY_CHARS = /^[\p{L}\p{M} .'’()-]+$/u;

/** Store types of an application: a list now; one `category` in applications sent before that. */
const categoriesOf = (store) => (Array.isArray(store.categories) ? store.categories : [store.category].filter(Boolean));
const categoryLabelOf = (store) => categoriesOf(store).map((c) => CATEGORY_LABEL[c] || c).join(', ');

// `suspended` = an approved account that is suspended now.
const APPLICATION = `select a.*, u.username, u.status as user_status, u.must_change_password,
  (select json_agg(json_build_object('id', r.id, 'message', r.message, 'requestedAt', r.created_at, 'response', r.response, 'respondedAt', r.responded_at) order by r.created_at, r.id)
     from app.application_info_requests r where r.application_id = a.id) as info_requests
  from app.store_applications a left join app.users u on u.id = a.user_id`;
const loadApplication = (db, id) => db.one(`${APPLICATION} where a.id = $1`, [id]);
const statusOf = (a) => (a.status === 'approved' && a.user_status === 'suspended' ? 'suspended' : a.status);
const openRequest = (a) => [...(a.info_requests || [])].reverse().find((r) => !r.response) || null;

// ---------------------------------------------------------------- applicant side
function applicationProblems(body, max) {
  const e = {};
  const st = body.store || {};
  const biz = body.business || {};
  const between = (v, min, most) => text(v).length >= min && text(v).length <= most;
  const types = st.categories;
  if (!between(body.fullName, 2, 20)) e.fullName = 'Enter your full name (2–20 characters).';
  else if (!LETTERS.test(text(body.fullName))) e.fullName = 'Use letters and spaces only.';
  if (!PHONE_RE.test(body.phone || '')) e.phone = 'Enter a valid mobile number.';
  if (text(body.email) && !EMAIL_RE.test(text(body.email))) e.email = 'Enter a valid email address.';
  if (!between(st.name, 2, 30)) e.storeName = 'Store name must be 2–30 characters.';
  else if (!STORE_NAME_CHARS.test(text(st.name))) e.storeName = "Use letters, numbers, spaces and . , & ' - ( ) / # @ + only.";
  if (!Array.isArray(types) || !types.length || !types.every((c) => CATEGORY_LABEL[c]) || new Set(types).size !== types.length) e.storeCategories = 'Choose at least one store type, each once.';
  if (!INDIAN_STATES.includes(st.state)) e.state = 'Select your state.';
  if (!between(st.city, 2, 40) || !CITY_CHARS.test(text(st.city))) e.city = 'Enter your city (2–40 letters).';
  if (!between(st.area, 2, 40)) e.area = 'Enter your area or locality (2–40 characters).';
  if (!between(st.addressLine1, 3, 30)) e.addressLine1 = 'Enter address line 1 (3–30 characters).';
  if (text(st.addressLine2).length > 30) e.addressLine2 = 'Address line 2 can be at most 30 characters.';
  if (!PINCODE_RE.test(text(st.pincode))) e.pincode = 'Enter a valid 6-digit PIN code.';
  if (!Number.isFinite(st.latitude) || !Number.isFinite(st.longitude) || Math.abs(st.latitude) > 90 || Math.abs(st.longitude) > 180) e.storeLocation = 'Pin your store on the map.';
  if (!SERVICE_RANGE_OPTIONS.includes(st.serviceRadiusMetres)) e.serviceRadius = 'Choose a service range.';
  else if (st.serviceRadiusMetres > max) e.serviceRadius = `Apna Mart currently allows up to ${formatRange(max)}.`;
  const gstin = text(biz.gstin) && gstinProblem(text(biz.gstin).toUpperCase());
  if (gstin) e.gstin = gstin === 'format' ? 'Enter a valid 15-character GSTIN.' : 'This GSTIN is not valid. Please check each character.';
  if (text(biz.fssai) && !FSSAI_RE.test(text(biz.fssai))) e.fssai = 'Enter the 14-digit FSSAI licence number.';
  return Object.keys(e).length ? e : null;
}

async function submit(c) {
  const { db, body } = c;
  const problems = applicationProblems(body, (await settings(db)).maxServiceRadiusMetres);
  if (problems) return invalid(problems);
  const taken = (code, msg) => fail(409, code, msg, { fieldErrors: { phone: msg } });
  if (await db.one('select 1 as x from app.users where phone = $1', [body.phone])) return taken('PHONE_EXISTS', 'This mobile number already has an Apna Mart account. Please log in instead.');
  if (await db.one("select 1 as x from app.store_applications where applicant_phone = $1 and status in ('pending', 'under_review')", [body.phone])) {
    return taken('APPLICATION_EXISTS', 'You have already applied with this number. Check your application status instead.');
  }
  await db.q("delete from app.store_applications where applicant_phone = $1 and status = 'unverified'", [body.phone]); // an unfinished attempt is replaced
  const st = body.store;
  const biz = body.business || {};
  const lines = { addressLine1: text(st.addressLine1), addressLine2: text(st.addressLine2) || null, area: text(st.area) };
  const store = {
    name: text(st.name),
    categories: st.categories,
    category: st.categories[0], // first type, for readers of the older one-type shape
    ...lines,
    address: [lines.addressLine1, lines.addressLine2, lines.area].filter(Boolean).join(', '),
    state: st.state,
    city: text(st.city),
    pincode: text(st.pincode),
    latitude: st.latitude,
    longitude: st.longitude,
    serviceRadiusMetres: st.serviceRadiusMetres,
  };
  const id = newId('app');
  const reference = `AMS-${pick('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6)}`;
  await db.q('insert into app.store_applications (id, reference, applicant_name, applicant_phone, applicant_email, store, business) values ($1, $2, $3, $4, $5, $6::text::jsonb, $7::text::jsonb)', [
    id,
    reference,
    text(body.fullName),
    body.phone,
    text(body.email) || null,
    json(store),
    json({ gstin: text(biz.gstin).toUpperCase() || null, fssai: text(biz.fssai) || null }),
  ]);
  return ok({ ...(await startVerification(c, { applicationId: id, phone: body.phone, purpose: 'application' })), applicationReference: reference }, 201);
}

async function issueStatusToken(db, applicationId) {
  const token = `ast_${randomHex(32)}`;
  await db.q('delete from app.one_time_tokens where expires_at < now()');
  await db.q("insert into app.one_time_tokens (token_hash, kind, subject_id, expires_at) values ($1, 'application_status', $2, now() + interval '30 minutes')", [await sha256(token), applicationId]);
  return token;
}
async function fromToken(db, token) {
  const t = await db.one("select subject_id from app.one_time_tokens where token_hash = $1 and kind = 'application_status' and expires_at > now()", [await sha256(text(token))]);
  return t ? loadApplication(db, t.subject_id) : null;
}

/** The applicant's own view. Never contains credentials. */
function applicantView(a) {
  const asked = openRequest(a);
  return {
    reference: a.reference,
    status: statusOf(a),
    submittedAt: iso(a.submitted_at),
    decidedAt: iso(a.decided_at),
    rejectionReason: a.status === 'rejected' ? a.reason : null,
    applicant: { fullName: a.applicant_name, phoneMasked: maskPhone(a.applicant_phone) },
    store: { name: a.store.name, address: a.store.address, city: a.store.city ?? null, serviceRadiusMetres: a.store.serviceRadiusMetres ?? null },
    infoRequest: asked ? { id: asked.id, message: asked.message, requestedAt: iso(asked.requestedAt) } : null,
    username: a.status === 'approved' ? a.username : null, // the password went by SMS, once
    credentialsSentAt: a.status === 'approved' ? iso(a.credentials_sent_at) : null,
  };
}

onVerified('application', async (c, v) => {
  await c.db.q("update app.store_applications set status = 'pending', submitted_at = now() where id = $1 and status = 'unverified'", [v.application_id]);
  const a = await loadApplication(c.db, v.application_id);
  if (!a) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
  return ok({ application: applicantView(a), statusToken: await issueStatusToken(c.db, a.id) });
});
onVerified('application_status', async (c, v) => {
  const a = await c.db.one(`${APPLICATION} where a.applicant_phone = $1 and a.status <> 'unverified' order by a.submitted_at desc limit 1`, [v.phone]);
  return ok({ application: a ? applicantView(a) : null, statusToken: a ? await issueStatusToken(c.db, a.id) : null });
});

/** Public applicant routes. */
export async function handleApplications(c) {
  const { db, method, path, body } = c;
  if (method === 'GET' && path === '/shopkeeper/service-range-options') {
    const { maxServiceRadiusMetres: max } = await settings(db);
    return ok({ options: rangeOptions(max), maxMetres: max, defaultMetres: Math.min(500, max) });
  }
  if (method !== 'POST' || !path.startsWith('/shopkeeper/applications')) return null;
  if (path === '/shopkeeper/applications') return submit(c);
  if (path === '/shopkeeper/applications/status-lookup') {
    if (!PHONE_RE.test(body.phone || '')) return invalidField('phone', 'Enter a valid mobile number.');
    const started = await startPhoneVerification(c, { phone: body.phone, purpose: 'application_status' }); // same answer either way
    return started.response || ok(started.otp);
  }
  if (!['/shopkeeper/applications/status', '/shopkeeper/applications/respond'].includes(path)) return null;
  const a = await fromToken(db, body.statusToken);
  if (!a) return fail(401, 'STATUS_TOKEN_EXPIRED', 'Please verify your mobile number again to see your application.');
  if (path.endsWith('/status')) return ok(applicantView(a));
  const asked = openRequest(a);
  if (!asked || !OPEN.includes(a.status)) return fail(409, 'NO_INFO_REQUESTED', 'Apna Mart has not asked for anything more right now.');
  const message = text(body.message);
  if (message.length < 3 || message.length > 1000) return invalidField('message', 'Write your reply (3–1000 characters).');
  await db.q('update app.application_info_requests set response = $2, responded_at = now() where id = $1', [asked.id, message]);
  return ok(applicantView(await loadApplication(db, a.id)));
}

// ---------------------------------------------------------------- admin side
const storeRow = (a) => ({
  id: a.id,
  type: 'store',
  reference: a.reference,
  status: statusOf(a),
  isNew: a.status === 'pending' && !a.viewed_at,
  submittedAt: iso(a.submitted_at),
  decidedAt: iso(a.decided_at),
  reason: a.reason,
  awaitingApplicant: Boolean(openRequest(a)),
  applicant: { id: a.user_id, name: a.applicant_name, phoneMasked: maskPhone(a.applicant_phone), username: a.username },
  store: { ...a.store, categories: categoriesOf(a.store), categoryLabel: categoryLabelOf(a.store) },
  storeId: a.store_id,
});
const storeDetail = (a) => ({
  ...storeRow(a),
  applicant: { ...storeRow(a).applicant, phone: a.applicant_phone, email: a.applicant_email },
  business: { gstin: a.business.gstin ?? null, fssai: a.business.fssai ?? null },
  documents: [], // document uploads are not supported yet
  infoRequests: (a.info_requests || []).map((r) => ({ ...r, requestedAt: iso(r.requestedAt), respondedAt: iso(r.respondedAt) })),
  reviewStartedAt: iso(a.review_started_at),
  credentialsSentAt: iso(a.credentials_sent_at),
  account: a.user_id ? { id: a.user_id, username: a.username, suspended: a.user_status === 'suspended', mustChangePassword: a.must_change_password } : null,
});

const PARTNER = `select a.*, u.full_name, u.phone, u.username, u.status as user_status from app.partner_applications a join app.users u on u.id = a.user_id`;
const partnerRow = (a) => ({
  id: a.id,
  type: 'partner',
  status: a.status === 'approved' && a.user_status === 'suspended' ? 'suspended' : a.status,
  submittedAt: iso(a.submitted_at),
  decidedAt: iso(a.decided_at),
  reason: a.reason,
  applicant: { id: a.user_id, name: a.full_name, phoneMasked: maskPhone(a.phone), username: a.username },
  vehicle: { type: a.vehicle_type, number: a.vehicle_number },
});

/**
 * Both kinds in one list, newest first. status: new (pending, never opened) | open (pending + under
 * review) | pending | under_review | approved | rejected | suspended.
 */
export async function listApplications(db, query, size = 25) {
  const p = params();
  const page = paging(query, { size, max: 100 });
  const where = [];
  if (['store', 'partner'].includes(query.type)) where.push(`x.type = ${p.add(query.type)}`);
  if (query.status === 'new') where.push("x.type = 'store' and x.status = 'pending' and x.viewed_at is null");
  else if (query.status === 'open') where.push("x.status in ('pending', 'under_review')");
  else if (query.status) where.push(`x.status = ${p.add(query.status)}`);
  if (text(query.q)) where.push(`x.words ilike ${p.add(like(text(query.q).slice(0, 60)))}`);
  const found = await db.q(
    `select x.id, x.type, count(*) over () as total from (
       select a.id, 'store' as type, case when a.status = 'approved' and u.status = 'suspended' then 'suspended' else a.status end as status, a.viewed_at, a.submitted_at,
         concat_ws(' ', a.applicant_name, a.reference, a.store ->> 'name', a.store ->> 'city') as words
       from app.store_applications a left join app.users u on u.id = a.user_id where a.status <> 'unverified'
       union all
       select a.id, 'partner', case when a.status = 'approved' and u.status = 'suspended' then 'suspended' else a.status end, null, a.submitted_at, concat_ws(' ', u.full_name, u.username)
       from app.partner_applications a join app.users u on u.id = a.user_id
     ) x ${where.length ? `where ${where.join(' and ')}` : ''} order by x.submitted_at desc, x.id limit ${page.pageSize} offset ${page.offset}`,
    p.values
  );
  const ids = (type) => json(found.filter((f) => f.type === type).map((f) => f.id));
  const byId = new Map();
  (await db.q(`${APPLICATION} where a.id in (select jsonb_array_elements_text($1::text::jsonb))`, [ids('store')])).forEach((a) => byId.set(a.id, storeRow(a)));
  (await db.q(`${PARTNER} where a.id in (select jsonb_array_elements_text($1::text::jsonb))`, [ids('partner')])).forEach((a) => byId.set(a.id, partnerRow(a)));
  return paged(found, page, (f) => byId.get(f.id));
}

async function usernameProblem(db, username, exceptUserId = null) {
  if (!USERNAME_RE.test(username)) return ['VALIDATION_ERROR', 'Use 3–20 lowercase letters, numbers or _ (start with a letter).'];
  if (await db.one('select 1 as x from app.users where username = $1 and id is distinct from $2', [username, exceptUserId])) return ['USERNAME_TAKEN', 'This username is already in use. Choose another.'];
  return null;
}

async function approveStore(c, admin, a) {
  const { db } = c;
  const username = text(c.body.username).toLowerCase();
  const problem = await usernameProblem(db, username, a.user_id);
  if (problem) return fail(problem[0] === 'USERNAME_TAKEN' ? 409 : 400, problem[0], problem[1], { fieldErrors: { username: problem[1] } });
  if (await db.one('select 1 as x from app.users where phone = $1 and id is distinct from $2', [a.applicant_phone, a.user_id])) return fail(409, 'PHONE_EXISTS', 'Another account already uses this mobile number.');

  const userId = a.user_id ?? (await createUser(db, { role: 'shopkeeper', status: 'active', fullName: a.applicant_name, phone: a.applicant_phone, phoneVerified: true, email: a.applicant_email })).id;
  await db.q("update app.users set username = $2, status = 'active', status_reason = null, status_changed_at = now() where id = $1", [userId, username]);
  await db.q("insert into app.account_status_history (user_id, from_status, to_status, changed_by) values ($1, 'pending', 'active', $2)", [userId, admin.id]);
  const s = a.store;
  // The shop starts closed and pickup-only; the owner opens it from their dashboard once set up.
  const { id: storeId } = await db.one(
    `insert into app.stores (id, owner_id, name, category, address, state, city, pincode, latitude, longitude, service_radius_metres, hours)
     values ('st_' || nextval('app.store_number_seq'), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text::jsonb) returning id`,
    [userId, s.name, categoryLabelOf(s), s.address, s.state, s.city, s.pincode, s.latitude, s.longitude, s.serviceRadiusMetres ?? 500, json(DAYS.map((day) => ({ day, open: '09:00', close: '21:00' })))]
  );
  const { temporaryPassword, expiresAt } = await issueTemporaryPassword(db, userId);
  await sendSms(c, a.applicant_phone, `Apna Mart: your store "${s.name}" is approved. Username: ${username}. Temporary password: ${temporaryPassword} (valid 72 h). You will set your own password at first login.`);
  await db.q("update app.store_applications set status = 'approved', reason = null, user_id = $2, store_id = $3, decided_at = now(), decided_by = $4, credentials_sent_at = now() where id = $1", [a.id, userId, storeId, admin.id]);
  await notify(db, userId, 'application_approved', { title: 'You’re approved', body: 'You can start using Apna Mart now.', params: { reason: '' } });
  await audit(db, admin.id, 'application_approve', 'user', userId, { applicationId: a.id, storeId });
  return ok({
    application: storeDetail(await loadApplication(db, a.id)),
    credentials: { username, temporaryPassword, expiresAt, sentTo: maskPhone(a.applicant_phone), channel: 'sms' }, // shown once, never returned again
  });
}

async function decideStore(c, admin, a, action) {
  const { db, body } = c;
  if (!OPEN.includes(a.status)) return fail(409, 'ALREADY_DECIDED', 'This application was already decided.');
  if (action === 'approve') return approveStore(c, admin, a);
  const review = "status = 'under_review', review_started_at = coalesce(review_started_at, now()), viewed_at = coalesce(viewed_at, now())";
  if (action === 'review') await db.q(`update app.store_applications set ${review} where id = $1`, [a.id]);
  if (action === 'request-info') {
    const message = text(body.message);
    if (message.length < 5 || message.length > 500) return invalidField('message', 'Say what you need (5–500 characters).');
    await db.q(`update app.store_applications set ${review} where id = $1`, [a.id]);
    await db.q('insert into app.application_info_requests (id, application_id, message, requested_by) values ($1, $2, $3, $4)', [newId('inf'), a.id, message, admin.id]);
    await sendSms(c, a.applicant_phone, `Apna Mart needs more information about your store application ${a.reference}. Open the app → Check application status to reply.`);
  }
  if (action === 'reject') {
    const reason = text(body.reason);
    if (reason.length < 3 || reason.length > 300) return invalidField('reason', 'Tell the applicant why (3–300 characters).');
    await db.q("update app.store_applications set status = 'rejected', reason = $2, decided_at = now(), decided_by = $3 where id = $1", [a.id, reason, admin.id]);
    if (a.user_id) await rejectUser(db, admin, a.user_id, reason);
    await sendSms(c, a.applicant_phone, `Apna Mart: your store application ${a.reference} was not approved. Reason: ${reason}`);
  }
  await audit(db, admin.id, `application_${action}`, 'application', a.id);
  return ok(storeDetail(await loadApplication(db, a.id)));
}

async function rejectUser(db, admin, userId, reason) {
  await db.q("update app.users set status = 'rejected', status_reason = $2, status_changed_at = now() where id = $1", [userId, reason]);
  await db.q("insert into app.account_status_history (user_id, from_status, to_status, reason, changed_by) values ($1, 'pending', 'rejected', $2, $3)", [userId, reason, admin.id]);
  await notify(db, userId, 'application_rejected', { title: 'Application not approved', body: reason, params: { reason } });
}

async function decidePartner(c, admin, id, action) {
  const { db, body } = c;
  const a = await db.one('select * from app.partner_applications where id = $1 for update', [id]);
  if (!a) return notFound('Application not found.');
  if (a.status !== 'pending') return fail(409, 'ALREADY_DECIDED', 'This application was already decided.');
  const reason = action === 'reject' ? text(body.reason) : null;
  if (action === 'reject') {
    if (reason.length < 3 || reason.length > 300) return invalidField('reason', 'Tell the applicant why (3–300 characters).');
    await rejectUser(db, admin, a.user_id, reason);
  } else {
    await db.q("update app.users set status = 'active', status_reason = null, status_changed_at = now() where id = $1", [a.user_id]);
    await db.q("insert into app.account_status_history (user_id, from_status, to_status, changed_by) values ($1, 'pending', 'active', $2)", [a.user_id, admin.id]);
    await notify(db, a.user_id, 'application_approved', { title: 'You’re approved', body: 'You can start using Apna Mart now.', params: { reason: '' } });
  }
  await db.q('update app.partner_applications set status = $2, reason = $3, decided_at = now(), decided_by = $4 where id = $1', [a.id, action === 'reject' ? 'rejected' : 'approved', reason, admin.id]);
  await audit(db, admin.id, `application_${action}`, 'user', a.user_id, { applicationId: a.id });
  return ok(partnerRow(await db.one(`${PARTNER} where a.id = $1`, [a.id])));
}

export async function handleAdminApplications(c, admin) {
  const { db, method, path, query } = c;
  if (method === 'GET' && path === '/admin/usernames/available') {
    const username = text(query.username).toLowerCase();
    const problem = await usernameProblem(db, username, query.exceptUserId || null);
    return ok({ username, available: !problem, reason: problem ? problem[1] : null });
  }
  if (method === 'GET' && path === '/admin/applications') return ok(await listApplications(db, query));

  let m = /^\/admin\/users\/([^/]+)\/reset-access$/.exec(path);
  if (method === 'POST' && m) {
    const u = await db.one('select * from app.users where id = $1', [decodeURIComponent(m[1])]);
    if (!u) return notFound('User not found.');
    if (u.role !== 'shopkeeper' || !['active', 'suspended'].includes(u.status)) return fail(409, 'NOT_ALLOWED', 'Access can only be reset for approved shopkeepers.');
    const { temporaryPassword, expiresAt } = await issueTemporaryPassword(db, u.id);
    await sendSms(c, u.phone, `Apna Mart: your login was reset. Username: ${u.username}. Temporary password: ${temporaryPassword} (valid 72 h). Set a new password when you log in.`);
    await audit(db, admin.id, 'access_reset', 'user', u.id);
    return ok({ credentials: { username: u.username, temporaryPassword, expiresAt, sentTo: maskPhone(u.phone), channel: 'sms' } });
  }

  m = /^\/admin\/applications\/([^/]+)(?:\/(review|request-info|approve|reject))?$/.exec(path);
  if (!m) return null;
  const id = decodeURIComponent(m[1]);
  if (method === 'POST') await db.q('select 1 from app.store_applications where id = $1 for update', [id]);
  const a = await loadApplication(db, id);
  if (a && a.status !== 'unverified') {
    if (method === 'GET' && !m[2]) {
      if (!a.viewed_at) await db.q('update app.store_applications set viewed_at = now() where id = $1', [a.id]);
      return ok({ ...storeDetail(a), isNew: false });
    }
    return method === 'POST' && m[2] ? decideStore(c, admin, a, m[2]) : null;
  }
  if (method === 'GET' && !m[2]) {
    const partner = await db.one(`${PARTNER} where a.id = $1`, [id]);
    return partner ? ok(partnerRow(partner)) : notFound('Application not found.');
  }
  return method === 'POST' && ['approve', 'reject'].includes(m[2]) ? decidePartner(c, admin, id, m[2]) : notFound('Application not found.');
}

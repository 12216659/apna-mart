// Shared helpers for the API: responses, validation patterns, crypto, geography, India time.
// Plain JavaScript with Web APIs only, so the same files run in the Supabase Edge Function (Deno),
// the local dev server (Node) and the tests.

export const ok = (data, status = 200, extra = {}) => ({ status, body: { data, ...extra } });
export const fail = (status, code, message, extra = {}) => ({ status, body: { error: { code, message, ...extra } } });
export const invalid = (fieldErrors, message = 'Please fix the highlighted fields.') => fail(400, 'VALIDATION_ERROR', message, { fieldErrors });
export const invalidField = (field, message) => invalid({ [field]: message }, message);
export const notFound = (message = 'Not found.') => fail(404, 'NOT_FOUND', message);

/** Throw to stop a request AND roll back everything it wrote. Returning fail() keeps the writes. */
export class Abort extends Error {
  constructor(response) {
    super(response.body?.error?.code || 'abort');
    this.response = response;
  }
}

export const USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;
export const PHONE_RE = /^\+91[6-9]\d{9}$/;
export const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,64}$/;

export const ACTIVE_STATUSES = ['placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery'];
export const COMPLETED_STATUSES = ['delivered', 'collected'];
export const CANCELLED_STATUSES = ['cancelled', 'rejected'];

export const text = (v) => String(v ?? '').trim();
/** Stores are numbered 1, 2, 3 … in the database and travel as text ("1"). Anything that is no such number becomes 0, which no store has. */
export const storeKey = (v) => (/^[1-9]\d{0,8}$/.test(text(v)) ? Number(v) : 0);
export const iso = (v) => (v == null ? null : new Date(v).toISOString());
export const json = (v) => JSON.stringify(v); // use with $n::text::jsonb
export const sqlList = (values) => values.map((v) => `'${v}'`).join(', '); // constants only, never user input
export const like = (q) => `%${String(q).replace(/[\\%_]/g, '\\$&')}%`;
export const truthy = (v) => v === true || v === 'true' || v === '1';

export function maskPhone(phone = '') {
  const d = String(phone).replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 2)}•••••${d.slice(7)}` : phone;
}

// ---------------------------------------------------------------- paging
export function paging(query, { size = 20, max = 50 } = {}) {
  const page = Math.min(100000, Math.max(1, Math.floor(Number(query.page)) || 1));
  const pageSize = Math.min(max, Math.max(1, Math.floor(Number(query.pageSize)) || size));
  return { page, pageSize, offset: (page - 1) * pageSize };
}
/** Rows must carry count(*) over () as `total` (or `total_rows` when the row has a total of its own). */
export function paged(rows, { page, pageSize }, map) {
  const total = Number(rows[0]?.total_rows ?? rows[0]?.total ?? 0);
  return { items: rows.map(map), page, pageSize, total, hasMore: page * pageSize < total };
}

/** Collects parameters so dynamic filters never interpolate user input. */
export function params(...initial) {
  const values = [...initial];
  return { values, add: (v) => `$${values.push(v)}` };
}

// ---------------------------------------------------------------- crypto
const encoder = new TextEncoder();
const toHex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => Uint8Array.from(hex.match(/../g) || [], (h) => parseInt(h, 16));
export const randomHex = (bytes = 16) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));
export const newId = (prefix) => `${prefix}_${randomHex(9)}`;
export const sha256 = async (value) => toHex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

/** Uniform random digits from a CSPRNG (rejection sampling avoids modulo bias). */
export function randomDigits(length) {
  const max = 10 ** length;
  const limit = Math.floor(0xffffffff / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return String(buf[0] % max).padStart(length, '0');
}

export function pick(alphabet, length) {
  const limit = 256 - (256 % alphabet.length);
  let out = '';
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) if (b < limit && out.length < length) out += alphabet[b % alphabet.length];
  }
  return out;
}

export function constantTimeEqual(a = '', b = '') {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const PBKDF2_ROUNDS = 210000; // OWASP minimum for PBKDF2-HMAC-SHA512
async function derive(password, saltHex, rounds) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: fromHex(saltHex), iterations: rounds }, key, 256));
}
export async function hashPassword(password) {
  const salt = randomHex(16);
  return `pbkdf2$${PBKDF2_ROUNDS}$${salt}$${await derive(password, salt, PBKDF2_ROUNDS)}`;
}
export async function checkPassword(stored, password) {
  const [, rounds, salt, expected] = (stored || `pbkdf2$${PBKDF2_ROUNDS}$${'00'.repeat(16)}$none`).split('$');
  return constantTimeEqual(await derive(String(password ?? ''), salt, Number(rounds)), expected); // unknown users take as long as real ones
}

async function sealKey(secret) {
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', encoder.encode(`otp-seal:${secret}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(secret, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `${toHex(iv)}.${toHex(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(secret), encoder.encode(value)))}`;
}
export async function unseal(secret, sealed) {
  if (!sealed) return null;
  const [iv, data] = sealed.split('.');
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(iv) }, await sealKey(secret), fromHex(data)));
  } catch {
    return null; // the key was rotated: the customer can ask for a new code
  }
}

// ---------------------------------------------------------------- geography
export const finitePoint = (p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude);
export const queryPoint = (q) => {
  if (!q.lat || !q.lng) return null;
  const p = { latitude: Number(q.lat), longitude: Number(q.lng) };
  return finitePoint(p) ? p : null;
};
/** Same formula as app.distance_m in the database. */
export function distanceMetres(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---------------------------------------------------------------- India time (UTC+5:30, no daylight saving)
export const TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 3600000;
export const istDate = (at = new Date()) => new Date(new Date(at).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
export const istWeekday = (dateKey) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${dateKey}T00:00:00Z`).getUTCDay()];
export const istTime = (dateKey, hhmm) => new Date(`${dateKey}T${hhmm}:00+05:30`);
export const addDays = (dateKey, days) => new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- uploads
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const looksLike = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP',
};
const UNREADABLE = 'The photo could not be read.';
/** Largest photo we store (decoded); the `images` bucket's file_size_limit matches it. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const TOO_LARGE = 'This photo is larger than 5 MB. Choose a smaller one.';
/** Validates a base64 photo (type by content, not by name; ≤ 5 MB) and stores it. Returns a response. */
export async function uploadImage(c, folder) {
  const type = text(c.body.contentType);
  const data = text(c.body.base64);
  if (!IMAGE_TYPES[type]) return invalidField('image', 'Use a JPG, PNG or WebP photo.');
  if (!data) return invalidField('image', UNREADABLE);
  if (data.length * 0.75 > MAX_IMAGE_BYTES + 3) return fail(413, 'FILE_TOO_LARGE', TOO_LARGE, { fieldErrors: { image: TOO_LARGE } });
  let bytes;
  try {
    bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
  } catch {
    return invalidField('image', UNREADABLE);
  }
  if (!looksLike[type](bytes)) return invalidField('image', UNREADABLE);
  return ok({ imageUrl: await c.storage.put(`${folder}/${randomHex(16)}.${IMAGE_TYPES[type]}`, bytes, type) }, 201);
}
/** Image links saved on records: https, or http only on this machine (local dev server). */
export const validImageUrl = (url) => typeof url === 'string' && url.length < 1000 && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.))/.test(url);

export const settings = async (db) => {
  const s = await db.one('select * from app.platform_settings');
  return {
    commissionRate: Number(s.commission_rate),
    partnerPay: s.partner_pay,
    codEnabled: s.cod_enabled,
    maxServiceRadiusMetres: s.max_service_radius_metres,
    testPayments: s.test_payments,
    logSms: s.log_sms,
    support: { phone: s.support_phone, email: s.support_email, hours: s.support_hours },
  };
};

/** Records an administrator's action. */
export const audit = (db, adminId, action, targetType, targetId, details = {}) =>
  db.q('insert into app.admin_audit_log (admin_id, action, target_type, target_id, details) values ($1, $2, $3, $4, $5::text::jsonb)', [adminId, action, targetType, targetId, json(details)]);

/** Inclusive from–to dates for reports; defaults to the last 7 days. Null when invalid or over a year. */
export function dateRange(query) {
  const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  const to = query.to || istDate();
  if (!isDate(to)) return null;
  const from = query.from || addDays(to, -6);
  if (!isDate(from) || from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 366) return null;
  return { from, to, start: istTime(from, '00:00').toISOString(), end: istTime(addDays(to, 1), '00:00').toISOString() };
}
export const round2 = (n) => Math.round(n * 100) / 100;

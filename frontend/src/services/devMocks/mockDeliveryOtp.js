// DEV-ONLY stand-in for the backend's order-OTP service (docs/API_CONTRACT_DRAFT.md §Delivery OTP and
// §Store pickup OTP). Two independent OTPs share these rules but never each other's records:
// - `delivery` (default): customer → delivery partner at the door;
// - `pickup`: customer → shopkeeper at the counter, for store-pickup orders.
// The rules here are the ones the real backend must apply:
// - one OTP per delivery order, created when the order is placed, from a CSPRNG (never hard-coded);
// - verification compares a salted SHA-256 hash in constant time (the plaintext is never compared);
// - expires after OTP_TTL_MS; the customer can get a new one (cool-down + daily cap);
// - OTP_MAX_ATTEMPTS wrong tries lock it; a verified OTP is marked used and cannot be used again;
// - only the customer's own endpoint returns the code; shop / partner / admin responses never do.
//
// `sealed` is the copy the customer's app reads. The real backend must keep it encrypted at rest
// (e.g. AES-256-GCM with a KMS-held key) and only decrypt it for GET /orders/:id/delivery-otp; this
// dev mock has no key store, so it keeps it as-is in the on-device dev database.
import * as Crypto from 'expo-crypto';

export const OTP_LENGTH = 4;
export const OTP_TTL_MS = 6 * 60 * 60 * 1000; // 6 h – long enough for a hyperlocal delivery
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_REGEN_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_REGENERATIONS = 3;

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Uniform 0..10^len-1 from a CSPRNG (rejection sampling avoids modulo bias). */
function randomDigits(len = OTP_LENGTH) {
  const max = 10 ** len;
  const limit = Math.floor(0xffffffff / max) * max;
  const buf = new Uint32Array(1);
  do Crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return String(buf[0] % max).padStart(len, '0');
}

const digest = (salt, otp) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${otp}`);

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const OTP_KINDS = { delivery: 'deliveryOtps', pickup: 'pickupOtps' };
const store = (db, kind = 'delivery') => {
  const k = OTP_KINDS[kind];
  if (!k) throw new Error(`Unknown OTP kind ${kind}`);
  return (db[k] = db[k] || {});
};

/** Creates (or replaces) the order's OTP. Returns the plaintext only for the dev console log. */
export async function issueOtp(db, order, { regenerations = 0, kind = 'delivery' } = {}) {
  const otp = randomDigits();
  const salt = toHex(Crypto.getRandomValues(new Uint8Array(16)));
  const at = Date.now();
  store(db, kind)[order.id] = {
    hash: await digest(salt, otp),
    salt,
    sealed: otp,
    createdAt: new Date(at).toISOString(),
    expiresAt: new Date(at + OTP_TTL_MS).toISOString(),
    attempts: 0,
    verifiedAt: null,
    verifiedBy: null,
    regenerations,
  };
  if (__DEV__) {
    // Dev only: lets you test the partner flow on one device. A real backend never logs OTPs.
    console.log(`[DEV MOCK] ${kind} code for order ${order.orderNumber} (shown only in the customer's app): ${otp}`);
  }
  return otp;
}

export const otpRecord = (db, orderId, kind = 'delivery') => store(db, kind)[orderId] || null;
export const attemptsLeft = (rec) => (rec ? Math.max(0, OTP_MAX_ATTEMPTS - rec.attempts) : null);
export const isExpired = (rec, at = Date.now()) => Boolean(rec) && new Date(rec.expiresAt).getTime() <= at;

/** The customer's view of their OTP (the only place the code leaves the backend). */
export function customerView(rec) {
  if (!rec) return null;
  const expired = isExpired(rec);
  return {
    code: expired || rec.verifiedAt || attemptsLeft(rec) === 0 ? null : rec.sealed, // nothing to show once it can't be used
    length: OTP_LENGTH,
    expiresAt: rec.expiresAt,
    expired,
    attemptsLeft: attemptsLeft(rec),
    locked: attemptsLeft(rec) === 0,
    canRegenerate: canRegenerate(rec).ok,
    verified: Boolean(rec.verifiedAt),
    verifiedAt: rec.verifiedAt || null,
  };
}

export function canRegenerate(rec, at = Date.now()) {
  if (!rec || rec.verifiedAt) return { ok: false, code: 'OTP_NOT_AVAILABLE' };
  if (rec.regenerations >= OTP_MAX_REGENERATIONS) return { ok: false, code: 'OTP_REGEN_LIMIT' };
  const wait = new Date(rec.createdAt).getTime() + OTP_REGEN_COOLDOWN_MS - at;
  if (wait > 0) return { ok: false, code: 'OTP_REGEN_TOO_SOON', retryAfterSeconds: Math.ceil(wait / 1000) };
  return { ok: true };
}

/**
 * Checks a code typed by the partner (delivery) or the shopkeeper (pickup). Never throws; returns { ok } or { ok: false, code, attemptsLeft }.
 * Expired / locked / used codes are refused without spending an attempt.
 */
export async function verifyOtp(db, order, typed, verifierId, kind = 'delivery') {
  const rec = otpRecord(db, order.id, kind);
  if (!rec) return { ok: false, code: 'OTP_NOT_AVAILABLE' };
  if (rec.verifiedAt) return { ok: false, code: 'OTP_ALREADY_USED' };
  if (attemptsLeft(rec) <= 0) return { ok: false, code: 'OTP_ATTEMPTS_EXCEEDED', attemptsLeft: 0 };
  if (isExpired(rec)) return { ok: false, code: 'OTP_EXPIRED' };
  const clean = String(typed ?? '').trim();
  const match = /^\d+$/.test(clean) && clean.length === OTP_LENGTH && constantTimeEqual(await digest(rec.salt, clean), rec.hash);
  if (!match) {
    rec.attempts += 1;
    const left = attemptsLeft(rec);
    return { ok: false, code: left === 0 ? 'OTP_ATTEMPTS_EXCEEDED' : 'OTP_INVALID', attemptsLeft: left };
  }
  // Re-check after the await: two simultaneous correct submissions must not both succeed.
  if (rec.verifiedAt) return { ok: false, code: 'OTP_ALREADY_USED' };
  rec.verifiedAt = new Date().toISOString();
  rec.verifiedBy = verifierId;
  rec.sealed = null; // used: nothing left to show or reuse
  return { ok: true, verifiedAt: rec.verifiedAt };
}

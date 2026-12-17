// Order OTPs. Two independent kinds share these rules:
// - `delivery`: customer → delivery partner at the door;  - `pickup`: customer → shopkeeper at the counter.
// Codes come from a CSPRNG, are checked against a salted hash, expire, lock after 5 wrong tries and work
// once. The readable copy is AES-GCM encrypted and only ever returned to the customer who owns the order.
import { constantTimeEqual, iso, randomDigits, randomHex, seal, settings, sha256, unseal } from './lib.js';

const LENGTH = 4;
const TTL_MS = 6 * 3600 * 1000;
const MAX_ATTEMPTS = 5;
const REGEN_COOLDOWN_MS = 60 * 1000;
const MAX_REGENERATIONS = 3;

export async function issueOtp(c, order, kind, regenerations = 0) {
  const code = randomDigits(LENGTH);
  const salt = randomHex(16);
  await c.db.q(
    `insert into app.order_otps (order_id, kind, hash, salt, sealed, expires_at, regenerations) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (order_id, kind) do update set hash = excluded.hash, salt = excluded.salt, sealed = excluded.sealed, created_at = now(),
       expires_at = excluded.expires_at, attempts = 0, regenerations = excluded.regenerations, verified_at = null, verified_by = null`,
    [order.id, kind, await sha256(`${salt}:${code}`), salt, await seal(c.config.otpKey, code), new Date(Date.now() + TTL_MS).toISOString(), regenerations]
  );
  if ((await settings(c.db)).logSms) c.log(`[DEV] ${kind} code for order ${order.order_number}: ${code}`);
}

export const otpRecord = (db, orderId, kind, { lock = false } = {}) => db.one(`select * from app.order_otps where order_id = $1 and kind = $2 ${lock ? 'for update' : ''}`, [orderId, kind]);
export const attemptsLeft = (rec) => (rec ? Math.max(0, MAX_ATTEMPTS - rec.attempts) : null);
export const isExpired = (rec) => Boolean(rec) && new Date(rec.expires_at).getTime() <= Date.now();

export function canRegenerate(rec) {
  if (!rec || rec.verified_at) return { ok: false, code: 'OTP_NOT_AVAILABLE' };
  if (rec.regenerations >= MAX_REGENERATIONS) return { ok: false, code: 'OTP_REGEN_LIMIT' };
  const wait = new Date(rec.created_at).getTime() + REGEN_COOLDOWN_MS - Date.now();
  return wait > 0 ? { ok: false, code: 'OTP_REGEN_TOO_SOON', retryAfterSeconds: Math.ceil(wait / 1000) } : { ok: true };
}

/** The customer's view – the only place the code leaves the backend. */
export async function customerView(c, rec) {
  const left = attemptsLeft(rec);
  const gone = isExpired(rec) || rec.verified_at || left === 0;
  return {
    code: gone ? null : await unseal(c.config.otpKey, rec.sealed),
    length: LENGTH,
    expiresAt: iso(rec.expires_at),
    expired: isExpired(rec),
    attemptsLeft: left,
    locked: left === 0,
    canRegenerate: canRegenerate(rec).ok,
    verified: Boolean(rec.verified_at),
    verifiedAt: iso(rec.verified_at),
  };
}

/** Returns { ok } or { ok: false, code, attemptsLeft }. Expired / locked / used codes don't cost an attempt. */
export async function verifyOtp(db, orderId, kind, typed, verifierId) {
  const rec = await otpRecord(db, orderId, kind, { lock: true });
  if (!rec) return { ok: false, code: 'OTP_NOT_AVAILABLE' };
  if (rec.verified_at) return { ok: false, code: 'OTP_ALREADY_USED' };
  if (attemptsLeft(rec) <= 0) return { ok: false, code: 'OTP_ATTEMPTS_EXCEEDED', attemptsLeft: 0 };
  if (isExpired(rec)) return { ok: false, code: 'OTP_EXPIRED' };
  const clean = String(typed ?? '').trim();
  if (clean.length !== LENGTH || !constantTimeEqual(await sha256(`${rec.salt}:${clean}`), rec.hash)) {
    await db.q('update app.order_otps set attempts = attempts + 1 where order_id = $1 and kind = $2', [orderId, kind]);
    const left = attemptsLeft(rec) - 1;
    return { ok: false, code: left === 0 ? 'OTP_ATTEMPTS_EXCEEDED' : 'OTP_INVALID', attemptsLeft: left };
  }
  await db.q('update app.order_otps set verified_at = now(), verified_by = $3, sealed = null where order_id = $1 and kind = $2', [orderId, kind, verifierId]);
  return { ok: true };
}

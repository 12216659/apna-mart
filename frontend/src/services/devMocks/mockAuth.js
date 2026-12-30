// DEV-ONLY fake implementation of the auth endpoints in docs/API_CONTRACT_DRAFT.md.
// State is kept in AsyncStorage so sessions survive a reload. OTP codes are random and are only
// printed to the dev console (standing in for an SMS gateway) – they are never shown in the UI.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import { DEV_PASSWORD, SEED_USERS } from './seed';

const DB_KEY = 'am.dev.mockDb.v2';
const OTP_TTL_S = 300;
const RESEND_AFTER_S = 30;
const MAX_ATTEMPTS = 5;
const ACCESS_TTL_MS = 15 * 60 * 1000;

let db = null;

const now = () => Date.now();
const randomId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 10)}${now().toString(36)}`;
/** Six digits from a CSPRNG (rejection sampling avoids modulo bias). */
function randomCode() {
  const limit = Math.floor(0xffffffff / 1000000) * 1000000;
  const buf = new Uint32Array(1);
  do Crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return String(buf[0] % 1000000).padStart(6, '0');
}
export const hash = (text) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `am-dev:${text}`);

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Password storage for accounts created or changed from this phase on: per-user random salt +
 * SHA-256 (the real backend must use argon2id/bcrypt instead – see the contract). Older seeded
 * accounts keep the legacy unsalted dev hash; checkPassword accepts both.
 */
export async function hashPassword(password) {
  const passwordSalt = toHex(Crypto.getRandomValues(new Uint8Array(16)));
  return { passwordSalt, passwordHash: await hash(`${passwordSalt}:${password}`) };
}

function constantTimeEqual(a = '', b = '') {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function checkPassword(user, password = '') {
  if (!user?.passwordHash) return false;
  const candidate = await hash(user.passwordSalt ? `${user.passwordSalt}:${password}` : password);
  return constantTimeEqual(candidate, user.passwordHash);
}

const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; // no 0/O/1/l/I
export const TEMP_PASSWORD_TTL_MS = 72 * 60 * 60 * 1000;

/** 12-character temporary password from a CSPRNG (rejection sampling, always has a letter and a digit). */
export function generateTempPassword(length = 12) {
  const limit = 256 - (256 % TEMP_ALPHABET.length);
  for (;;) {
    let out = '';
    while (out.length < length) {
      const buf = Crypto.getRandomValues(new Uint8Array(length * 2));
      for (const b of buf) if (b < limit && out.length < length) out += TEMP_ALPHABET[b % TEMP_ALPHABET.length];
    }
    if (/[A-Za-z]/.test(out) && /\d/.test(out)) return out;
  }
}

/** Gives `user` a fresh temporary password (hash only is stored) and signs them out everywhere. */
export async function issueTemporaryPassword(user) {
  const temporaryPassword = generateTempPassword();
  Object.assign(user, await hashPassword(temporaryPassword), { mustChangePassword: true, tempPasswordExpiresAt: new Date(now() + TEMP_PASSWORD_TTL_MS).toISOString() });
  revokeAllSessions(user.id);
  return { temporaryPassword, expiresAt: user.tempPasswordExpiresAt };
}

export function revokeAllSessions(userId) {
  Object.keys(db.access || {}).forEach((k) => db.access[k].userId === userId && delete db.access[k]);
  Object.keys(db.refresh || {}).forEach((k) => db.refresh[k].userId === userId && delete db.refresh[k]);
}

/** Extra OTP purposes owned by other mocks (e.g. shop applications): purpose → async (db, v) => response. */
const verifyHandlers = {};
export const registerVerifyHandler = (purpose, fn) => {
  verifyHandlers[purpose] = fn;
};

/** Stand-in for the SMS gateway: dev console only. */
export function sendSms(phone, text) {
  if (__DEV__) console.log(`[DEV MOCK SMS] to ${maskPhone(phone)}: ${text}`);
}

export function maskPhone(phone = '') {
  const d = phone.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 2)}•••••${d.slice(7)}` : phone;
}

export async function load() {
  if (db) {
    db.addresses = db.addresses || [];
    return db;
  }
  try {
    db = JSON.parse((await AsyncStorage.getItem(DB_KEY)) || 'null');
  } catch {
    db = null;
  }
  if (!db) {
    const pw = await hash(DEV_PASSWORD);
    db = {
      users: SEED_USERS.map((u, i) => ({ ...u, id: `usr_seed${i + 1}`, passwordHash: pw, phoneVerified: true, email: null, avatarUrl: null })),
      verifications: {},
      access: {},
      refresh: {},
      resetTokens: {},
      addresses: [],
    };
    await save();
  }
  // Older saved mock DBs: give seeded accounts fields added in later phases (e.g. storeId, F7)
  // and add seed accounts introduced later (e.g. rider_pending, F10).
  for (const seed of SEED_USERS) {
    const u = db.users.find((x) => x.username === seed.username);
    if (u && seed.storeId && !u.storeId) u.storeId = seed.storeId;
    if (u && !u.createdAt) u.createdAt = '2026-01-05T09:00:00.000Z'; // a fixed sample registration date
    if (!u) db.users.push({ ...seed, id: `usr_${seed.username}`, passwordHash: await hash(DEV_PASSWORD), phoneVerified: true, email: null, avatarUrl: null });
  }
  return db;
}

export async function save() {
  await AsyncStorage.setItem(DB_KEY, JSON.stringify(db));
}

export async function resetMockDb() {
  db = null;
  await AsyncStorage.removeItem(DB_KEY);
}

export const randomIdFor = (prefix) => randomId(prefix);

export const ok = (data, status = 200) => ({ status, body: { data } });
export const fail = (status, code, message, extra = {}) => ({ status, body: { error: { code, message, ...extra } } });

export function publicUser(u) {
  const { passwordHash: _omit, passwordSalt: _salt, tempPasswordExpiresAt: _exp, ...rest } = u;
  return { ...rest, mustChangePassword: Boolean(u.mustChangePassword), hasPassword: Boolean(u.passwordHash), phoneMasked: maskPhone(u.phone) };
}

export function issueTokens(userId) {
  const accessToken = randomId('acc');
  const refreshToken = randomId('ref');
  db.access[accessToken] = { userId, exp: now() + ACCESS_TTL_MS };
  db.refresh[refreshToken] = { userId };
  return { accessToken, refreshToken };
}

export function startVerification({ userId, phone, purpose, applicationId = null }) {
  const id = randomId('ver');
  const code = randomCode();
  db.verifications[id] = { userId, applicationId, phone, purpose, code, expiresAt: now() + OTP_TTL_S * 1000, resendAt: now() + RESEND_AFTER_S * 1000, attemptsLeft: MAX_ATTEMPTS };
  if (__DEV__) console.log(`[DEV MOCK SMS] ${purpose} code for ${maskPhone(phone)}: ${code}`);
  return otpPayload(id);
}

// Phone codes are not checked for now, like the real API (supabase/functions/api/auth.js): any 6 digits pass,
// except for admin accounts. Tests of the real rules switch the check on.
let checkCodes = false;
export const setCheckCodes = (on) => {
  checkCodes = on;
};
const mustCheck = (phone) => checkCodes || db.users.some((u) => u.phone === phone && u.role === 'admin');

/**
 * Checks a typed code against a verification. Returns an error response, or null when it is correct.
 * The caller deletes the verification, so a correct code can only ever be used once.
 */
export async function checkCode(v, code) {
  if (!v) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
  if (v.expiresAt < now()) return fail(410, 'OTP_EXPIRED', 'This code has expired. Request a new one.');
  if (/^\d{6}$/.test(String(code ?? '')) && !mustCheck(v.phone)) return null;
  if (v.attemptsLeft <= 0) return fail(429, 'OTP_ATTEMPTS_EXCEEDED', 'Too many wrong attempts. Request a new code.');
  if (constantTimeEqual(String(code ?? ''), v.code)) return null;
  v.attemptsLeft -= 1;
  await save();
  if (v.attemptsLeft <= 0) return fail(429, 'OTP_ATTEMPTS_EXCEEDED', 'Too many wrong attempts. Request a new code.');
  return fail(400, 'OTP_INVALID', 'Incorrect code.', { details: { attemptsLeft: v.attemptsLeft } });
}

/** An account already owns this phone. (A customer sign-up that never proved the number doesn't count.) */
const ownsPhone = (phone) => db.users.some((u) => u.phone === phone && (u.phoneVerified || u.role !== 'customer'));
const PHONE_EXISTS = () =>
  fail(409, 'PHONE_EXISTS', 'You already have an account with this mobile number. Please login instead.', { fieldErrors: { phone: 'You already have an account with this mobile number. Please login instead.' } });
const SUSPENDED = () => fail(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');

function otpPayload(id) {
  const v = db.verifications[id];
  return {
    verificationId: id,
    sent: true,
    phoneMasked: maskPhone(v.phone),
    expiresIn: Math.max(0, Math.round((v.expiresAt - now()) / 1000)),
    resendAfter: Math.max(0, Math.round((v.resendAt - now()) / 1000)),
    attemptsLeft: v.attemptsLeft,
  };
}

export function userFromAuth(headers) {
  const token = (headers?.Authorization || '').replace(/^Bearer /, '');
  const session = db.access[token];
  if (!session || session.exp < now()) return null;
  const user = db.users.find((u) => u.id === session.userId) || null;
  return user && !user.suspended ? user : null; // suspended (F10) → treated as signed out
}

export const USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;
export const PHONE_RE = /^\+91[6-9]\d{9}$/;

export async function handleAuth(method, path, { body = {}, query = {}, headers = {} }) {
  await load();
  const route = `${method} ${path}`;

  switch (route) {
    case 'GET /auth/username-available': {
      const u = String(query.username || '').toLowerCase();
      if (!USERNAME_RE.test(u)) return fail(400, 'VALIDATION_ERROR', 'Invalid username.', { fieldErrors: { username: 'Invalid username.' } });
      return ok({ available: !db.users.some((x) => x.username === u) });
    }

    // Phone-first sign-up and log-in: sends a code before any account is created or opened.
    case 'POST /auth/otp/request': {
      const purpose = body.purpose === 'register' ? 'register' : body.purpose === 'phone_login' ? 'phone_login' : null;
      if (!purpose) return fail(400, 'VALIDATION_ERROR', 'Unknown purpose.');
      if (!PHONE_RE.test(body.phone || '')) return fail(400, 'VALIDATION_ERROR', 'Enter a valid mobile number.', { fieldErrors: { phone: 'Enter a valid mobile number.' } });
      if (purpose === 'register' && ownsPhone(body.phone)) return PHONE_EXISTS();
      // One live code per phone and purpose; asking again has the same cool-down as "resend".
      const live = Object.entries(db.verifications).filter(([, v]) => v.phone === body.phone && v.purpose === purpose);
      const wait = Math.max(0, ...live.map(([, v]) => v.resendAt - now()));
      if (wait > 0) return fail(429, 'OTP_RESEND_TOO_SOON', 'Please wait before requesting another code.', { details: { retryAfter: Math.ceil(wait / 1000) } });
      live.forEach(([id]) => delete db.verifications[id]);
      // A login code is sent whether or not the number has an account (no account enumeration);
      // only someone who proves they own the number learns that there is none.
      const otp = startVerification({ userId: null, phone: body.phone, purpose });
      await save();
      return ok(otp);
    }

    case 'POST /auth/register': {
      // PDF flow: the phone is proved first, then one call creates the account and signs in.
      if (body.verificationId) {
        const name = String(body.username || '').toLowerCase();
        const errors = {};
        if (!body.fullName || String(body.fullName).trim().length < 2) errors.fullName = 'Enter your full name.';
        if (!USERNAME_RE.test(name)) errors.username = 'Invalid username.';
        if (body.acceptedTerms !== true) errors.acceptedTerms = 'Accept the Privacy Policy and Terms to continue.';
        if (Object.keys(errors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors: errors });
        const v = db.verifications[body.verificationId];
        if (v && (v.purpose !== 'register' || v.phone !== body.phone)) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
        // Checked before the code so a taken username never uses up the OTP.
        if (db.users.some((u) => u.username === name && !(u.phone === body.phone && !u.phoneVerified))) {
          return fail(409, 'USERNAME_TAKEN', 'Username already taken. Please choose another username.', { fieldErrors: { username: 'Username already taken. Please choose another username.' } });
        }
        const wrong = await checkCode(v, body.code);
        if (wrong) return wrong;
        delete db.verifications[body.verificationId];
        if (ownsPhone(body.phone)) return PHONE_EXISTS();
        // An older sign-up that never proved this number does not block its real owner.
        db.users = db.users.filter((u) => u.phone !== body.phone);
        const created = {
          id: randomId('usr'),
          fullName: String(body.fullName).trim(),
          username: name,
          phone: body.phone,
          phoneVerified: true,
          email: null,
          avatarUrl: null,
          role: 'customer',
          approvalStatus: 'approved',
          passwordHash: null, // logs in by OTP; "Forgot password" can set one later
          acceptedTermsAt: new Date().toISOString(),
        };
        db.users.push(created);
        const session = issueTokens(created.id);
        await save();
        return ok({ ...session, user: publicUser(created) }, 201);
      }
      const username = String(body.username || '').toLowerCase();
      const fieldErrors = {};
      if (!body.fullName || String(body.fullName).trim().length < 2) fieldErrors.fullName = 'Enter your full name.';
      if (!USERNAME_RE.test(username)) fieldErrors.username = 'Invalid username.';
      if (!PHONE_RE.test(body.phone || '')) fieldErrors.phone = 'Enter a valid mobile number.';
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,64}$/.test(body.password || '')) fieldErrors.password = 'Password too weak.';
      if (Object.keys(fieldErrors).length) return fail(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors });
      if (db.users.some((u) => u.username === username)) {
        return fail(409, 'USERNAME_TAKEN', 'Username already taken. Please choose another username.', { fieldErrors: { username: 'Username already taken. Please choose another username.' } });
      }
      if (db.users.some((u) => u.phone === body.phone)) {
        return fail(409, 'PHONE_EXISTS', 'You already have an account with this mobile number. Please login instead.', { fieldErrors: { phone: 'You already have an account with this mobile number. Please login instead.' } });
      }
      const user = {
        id: randomId('usr'),
        fullName: String(body.fullName).trim(),
        username,
        phone: body.phone,
        phoneVerified: false,
        email: null,
        avatarUrl: null,
        role: 'customer',
        approvalStatus: 'approved',
        passwordHash: await hash(body.password),
      };
      db.users.push(user);
      const otp = startVerification({ userId: user.id, phone: user.phone, purpose: 'signup' });
      await save();
      return ok(otp, 201);
    }

    case 'POST /auth/otp/resend': {
      const v = db.verifications[body.verificationId];
      if (!v) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
      if (v.resendAt > now()) {
        return fail(429, 'OTP_RESEND_TOO_SOON', 'Please wait before requesting another code.', { details: { retryAfter: Math.ceil((v.resendAt - now()) / 1000) } });
      }
      delete db.verifications[body.verificationId];
      const otp = startVerification(v);
      await save();
      return ok(otp);
    }

    case 'POST /auth/otp/verify': {
      const v = db.verifications[body.verificationId];
      // Used only by POST /auth/register and by the signed-in account's own endpoints (mockAccount.js).
      if (['register', 'change_phone', 'set_password', 'delete_account'].includes(v?.purpose)) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
      const wrong = await checkCode(v, body.code);
      if (wrong) return wrong;
      delete db.verifications[body.verificationId];
      if (verifyHandlers[v.purpose]) {
        const res = await verifyHandlers[v.purpose](db, v);
        await save();
        return res;
      }
      if (v.purpose === 'phone_login') {
        const owner = db.users.find((u) => u.phone === v.phone);
        if (!owner) {
          await save();
          return fail(404, 'NO_ACCOUNT', 'There is no account with this mobile number. Create one to continue.');
        }
        if (owner.suspended) return SUSPENDED();
        owner.phoneVerified = true;
        const session = issueTokens(owner.id);
        await save();
        return ok({ ...session, user: publicUser(owner) });
      }
      const user = db.users.find((u) => u.id === v.userId);
      if (v.purpose === 'reset') {
        const resetToken = randomId('rst');
        db.resetTokens[resetToken] = { userId: v.userId, exp: now() + 10 * 60 * 1000 };
        await save();
        return ok({ resetToken });
      }
      if (!user) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
      user.phoneVerified = true;
      const tokens = issueTokens(user.id);
      await save();
      return ok({ ...tokens, user: publicUser(user) });
    }

    case 'POST /auth/login': {
      const id = String(body.identifier || '').trim().toLowerCase();
      const phone = /^\d{10}$/.test(id) ? `+91${id}` : id;
      const user = db.users.find((u) => u.username === id || u.phone === phone);
      if (!user || !(await checkPassword(user, body.password || ''))) {
        return fail(401, 'INVALID_CREDENTIALS', 'Incorrect username/phone or password.');
      }
      if (user.suspended) return SUSPENDED();
      if (user.mustChangePassword && user.tempPasswordExpiresAt && Date.parse(user.tempPasswordExpiresAt) < now()) {
        return fail(403, 'TEMP_PASSWORD_EXPIRED', 'Your temporary password has expired. Ask the Apna Mart team to reset your access.');
      }
      if (!user.phoneVerified) {
        const otp = startVerification({ userId: user.id, phone: user.phone, purpose: 'login' });
        await save();
        return fail(403, 'PHONE_NOT_VERIFIED', 'Please verify your mobile number to continue.', { details: otp });
      }
      const tokens = issueTokens(user.id);
      await save();
      return ok({ ...tokens, user: publicUser(user) });
    }


    case 'POST /auth/password/forgot': {
      const user = db.users.find((u) => u.phone === body.phone);
      // Same response shape whether or not the number exists (no account enumeration).
      const otp = startVerification({ userId: user?.id ?? null, phone: body.phone || '', purpose: 'reset' });
      await save();
      return ok(otp);
    }

    case 'POST /auth/password/reset': {
      const r = db.resetTokens[body.resetToken];
      if (!r || r.exp < now() || !r.userId) return fail(410, 'RESET_TOKEN_EXPIRED', 'This reset link has expired. Please start again.');
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,64}$/.test(body.newPassword || '')) {
        return fail(400, 'VALIDATION_ERROR', 'Password too weak.', { fieldErrors: { newPassword: 'Password too weak.' } });
      }
      const user = db.users.find((u) => u.id === r.userId);
      Object.assign(user, await hashPassword(body.newPassword), { mustChangePassword: false, tempPasswordExpiresAt: null });
      delete db.resetTokens[body.resetToken];
      Object.keys(db.refresh).forEach((k) => db.refresh[k].userId === user.id && delete db.refresh[k]);
      await save();
      return ok({ ok: true });
    }

    // First login with a temporary password (and any later change): the current password is required.
    case 'POST /auth/password/change': {
      const user = userFromAuth(headers);
      if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
      if (!(await checkPassword(user, body.currentPassword || ''))) {
        return fail(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.', { fieldErrors: { currentPassword: 'Your current password is incorrect.' } });
      }
      const next = String(body.newPassword || '');
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,64}$/.test(next)) return fail(400, 'VALIDATION_ERROR', 'Password too weak.', { fieldErrors: { newPassword: 'Password too weak.' } });
      if (await checkPassword(user, next)) {
        return fail(400, 'VALIDATION_ERROR', 'Choose a password different from the current one.', { fieldErrors: { newPassword: 'Choose a password different from the current one.' } });
      }
      Object.assign(user, await hashPassword(next), { mustChangePassword: false, tempPasswordExpiresAt: null });
      // Every existing session (incl. other devices) is revoked; this device gets a fresh pair.
      revokeAllSessions(user.id);
      const tokens = issueTokens(user.id);
      await save();
      return ok({ ...tokens, user: publicUser(user) });
    }

    case 'POST /auth/refresh': {
      const session = db.refresh[body.refreshToken];
      if (!session) return fail(401, 'UNAUTHORIZED', 'Session expired.');
      delete db.refresh[body.refreshToken];
      const tokens = issueTokens(session.userId);
      await save();
      return ok(tokens);
    }

    case 'POST /auth/logout': {
      delete db.refresh[body.refreshToken];
      await save();
      return ok({ ok: true });
    }

    case 'GET /users/me': {
      const user = userFromAuth(headers);
      if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
      return ok(publicUser(user));
    }

    default:
      return null;
  }
}

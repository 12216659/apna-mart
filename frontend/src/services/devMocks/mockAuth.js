// DEV-ONLY fake implementation of the auth endpoints in docs/API_CONTRACT_DRAFT.md.
// State is kept in AsyncStorage so sessions survive a reload. OTP codes are random and are only
// printed to the dev console (standing in for an SMS gateway) – they are never shown in the UI.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import { DEV_PASSWORD, SEED_USERS } from './seed';

const DB_KEY = 'am.dev.mockDb.v1';
const OTP_TTL_S = 300;
const RESEND_AFTER_S = 30;
const MAX_ATTEMPTS = 5;
const ACCESS_TTL_MS = 15 * 60 * 1000;

let db = null;

const now = () => Date.now();
const randomId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 10)}${now().toString(36)}`;
const randomCode = () => String(Math.floor(100000 + Math.random() * 900000));
export const hash = (text) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `am-dev:${text}`);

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
  const { passwordHash: _omit, ...rest } = u;
  return { ...rest, phoneMasked: maskPhone(u.phone) };
}

function issueTokens(userId) {
  const accessToken = randomId('acc');
  const refreshToken = randomId('ref');
  db.access[accessToken] = { userId, exp: now() + ACCESS_TTL_MS };
  db.refresh[refreshToken] = { userId };
  return { accessToken, refreshToken };
}

export function startVerification({ userId, phone, purpose }) {
  const id = randomId('ver');
  const code = randomCode();
  db.verifications[id] = { userId, phone, purpose, code, expiresAt: now() + OTP_TTL_S * 1000, resendAt: now() + RESEND_AFTER_S * 1000, attemptsLeft: MAX_ATTEMPTS };
  if (__DEV__) console.log(`[DEV MOCK SMS] ${purpose} code for ${maskPhone(phone)}: ${code}`);
  return otpPayload(id);
}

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

    case 'POST /auth/register': {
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
      if (!v) return fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');
      if (v.expiresAt < now()) return fail(410, 'OTP_EXPIRED', 'This code has expired. Request a new one.');
      if (v.attemptsLeft <= 0) return fail(429, 'OTP_ATTEMPTS_EXCEEDED', 'Too many wrong attempts. Request a new code.');
      if (String(body.code) !== v.code) {
        v.attemptsLeft -= 1;
        await save();
        if (v.attemptsLeft <= 0) return fail(429, 'OTP_ATTEMPTS_EXCEEDED', 'Too many wrong attempts. Request a new code.');
        return fail(400, 'OTP_INVALID', 'Incorrect code.', { details: { attemptsLeft: v.attemptsLeft } });
      }
      delete db.verifications[body.verificationId];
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
      if (!user || user.passwordHash !== (await hash(body.password || ''))) {
        return fail(401, 'INVALID_CREDENTIALS', 'Incorrect username/phone or password.');
      }
      if (user.suspended) return fail(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact support.');
      if (!user.phoneVerified) {
        const otp = startVerification({ userId: user.id, phone: user.phone, purpose: 'login' });
        await save();
        return fail(403, 'PHONE_NOT_VERIFIED', 'Please verify your mobile number to continue.', { details: otp });
      }
      const tokens = issueTokens(user.id);
      await save();
      return ok({ ...tokens, user: publicUser(user) });
    }

    case 'POST /auth/google':
      return fail(501, 'GOOGLE_NOT_AVAILABLE', 'Google sign-in is not available in the dev mock.');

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
      user.passwordHash = await hash(body.newPassword);
      delete db.resetTokens[body.resetToken];
      Object.keys(db.refresh).forEach((k) => db.refresh[k].userId === user.id && delete db.refresh[k]);
      await save();
      return ok({ ok: true });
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

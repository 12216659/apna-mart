// DEV-ONLY /users/me changes and /support, with the same rules as supabase/functions/api/profile.js and
// support.js. Nobody answers support requests in the mock.
import { PHONE_RE, USERNAME_RE, checkCode, fail, hashPassword, issueTokens, load, ok, publicUser, randomIdFor, revokeAllSessions, save, startVerification, userFromAuth } from './mockAuth';

const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,64}$/;
const USERNAME_COOLDOWN_MS = 30 * 86400000;
const CLOSED = ['delivered', 'collected', 'cancelled', 'rejected'];
const TOPICS = ['order', 'payment', 'account', 'feedback', 'other'];

const invalid = (fieldErrors) => fail(400, 'VALIDATION_ERROR', Object.values(fieldErrors)[0], { fieldErrors });
const expired = () => fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');

/** Null when the code was right (and is now used up). */
async function takeCode(db, { verificationId, code }, purpose, user) {
  const v = db.verifications[verificationId];
  if (!v || v.purpose !== purpose || v.userId !== user.id) return { error: expired() };
  const error = await checkCode(v, code);
  if (error) return { error };
  delete db.verifications[verificationId];
  return { verification: v };
}

/** One live code per phone and purpose, with the cool-down of "resend". */
async function sendCode(db, user, phone, purpose) {
  const live = Object.entries(db.verifications).filter(([, v]) => v.phone === phone && v.purpose === purpose);
  const wait = Math.max(0, ...live.map(([, v]) => v.resendAt - Date.now()));
  if (wait > 0) return fail(429, 'OTP_RESEND_TOO_SOON', 'Please wait before requesting another code.', { details: { retryAfter: Math.ceil(wait / 1000) } });
  live.forEach(([id]) => delete db.verifications[id]);
  const otp = startVerification({ userId: user.id, phone, purpose });
  await save();
  return ok(otp);
}

async function newSession(user) {
  revokeAllSessions(user.id);
  const tokens = issueTokens(user.id);
  await save();
  return ok({ ...tokens, user: publicUser(user) });
}

async function updateProfile(db, user, body) {
  const fullName = 'fullName' in body ? String(body.fullName).trim() : user.fullName;
  const username = 'username' in body ? String(body.username).trim().toLowerCase() : user.username;
  if (fullName.length < 2 || fullName.length > 60) return invalid({ fullName: 'Enter your full name.' });
  if (username !== user.username) {
    if (!USERNAME_RE.test(username)) return invalid({ username: 'Invalid username.' });
    if (user.usernameChangedAt && Date.now() - user.usernameChangedAt < USERNAME_COOLDOWN_MS) return fail(409, 'USERNAME_CHANGE_TOO_SOON', 'You can change your username once every 30 days.');
    if (db.users.some((u) => u.username === username)) return fail(409, 'USERNAME_TAKEN', 'Username already taken. Please choose another username.');
    user.usernameChangedAt = Date.now();
  }
  Object.assign(user, { fullName, username });
  await save();
  return ok(publicUser(user));
}

async function handleMe(db, user, route, body) {
  const busy = () => (db.orders || []).some((o) => o.userId === user.id && !CLOSED.includes(o.status));
  const ordersFirst = () => fail(409, 'ACTIVE_ORDERS', 'You have an order in progress. Delete your account once it is finished or cancelled.');
  switch (route) {
    case 'PATCH /users/me':
      return updateProfile(db, user, body);
    case 'POST /users/me/avatar':
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(body.contentType) || !body.base64) return invalid({ image: 'Use a JPG, PNG or WebP photo.' });
      if (body.base64.length * 0.75 > 5 * 1024 * 1024) return fail(413, 'FILE_TOO_LARGE', 'This photo is larger than 5 MB. Choose a smaller one.');
      user.avatarUrl = `data:${body.contentType};base64,${body.base64}`;
      await save();
      return ok(publicUser(user));
    case 'DELETE /users/me/avatar':
      user.avatarUrl = null;
      await save();
      return ok(publicUser(user));
    case 'POST /users/me/code':
      if (!['set_password', 'delete_account'].includes(body.purpose)) return fail(400, 'VALIDATION_ERROR', 'Unknown purpose.');
      return body.purpose === 'delete_account' && busy() ? ordersFirst() : sendCode(db, user, user.phone, body.purpose);
    case 'POST /users/me/phone':
      if (!PHONE_RE.test(body.phone || '')) return invalid({ phone: 'Enter a valid mobile number.' });
      if (body.phone === user.phone) return invalid({ phone: 'This is already your mobile number.' });
      return sendCode(db, user, body.phone, 'change_phone');
    case 'POST /users/me/phone/confirm': {
      const { error, verification } = await takeCode(db, body, 'change_phone', user);
      if (error) return error;
      if (db.users.some((u) => u.phone === verification.phone && u.phoneVerified)) return fail(409, 'PHONE_EXISTS', 'Another account already uses this mobile number.');
      db.users = db.users.filter((u) => u.phone !== verification.phone);
      user.phone = verification.phone;
      return newSession(user);
    }
    case 'POST /users/me/password': {
      if (user.passwordHash) return fail(409, 'PASSWORD_EXISTS', 'This account already has a password. Change it with your current password.');
      if (!PASSWORD_RE.test(body.newPassword || '')) return invalid({ newPassword: 'Password too weak.' });
      const { error } = await takeCode(db, body, 'set_password', user);
      if (error) return error;
      Object.assign(user, await hashPassword(body.newPassword));
      return newSession(user);
    }
    case 'POST /users/me/delete': {
      if (busy()) return ordersFirst();
      const { error } = await takeCode(db, body, 'delete_account', user);
      if (error) return error;
      revokeAllSessions(user.id);
      db.addresses = db.addresses.filter((a) => a.userId !== user.id);
      db.supportRequests = (db.supportRequests || []).filter((r) => r.userId !== user.id);
      delete (db.notifications || {})[user.id];
      Object.assign(user, { fullName: 'Deleted customer', username: null, phone: `deleted:${user.id}`, phoneVerified: false, email: null, avatarUrl: null, passwordHash: null, suspended: true });
      await save();
      return ok({ deleted: true });
    }
    default:
      return null;
  }
}

async function handleSupport(db, user, route, body) {
  db.supportRequests = db.supportRequests || [];
  if (route === 'GET /support/requests') {
    const items = db.supportRequests.filter((r) => r.userId === user.id).map(({ userId: _u, ...r }) => r);
    return ok({ items, page: 1, pageSize: 20, total: items.length, hasMore: false });
  }
  if (route !== 'POST /support/requests') return null;
  const message = String(body.message || '').trim();
  if (!TOPICS.includes(body.topic)) return invalid({ topic: 'Choose what this is about.' });
  if (message.length < 10 || message.length > 1000) return invalid({ message: 'Write 10–1000 characters.' });
  const order = body.orderId ? (db.orders || []).find((o) => o.id === body.orderId && o.userId === user.id) : null;
  if (body.orderId && !order) return fail(404, 'NOT_FOUND', 'Order not found.');
  const id = randomIdFor('sup');
  const request = { id, reference: `SR-${id.slice(-8).toUpperCase()}`, topic: body.topic, message, status: 'open', orderId: order?.id ?? null, orderNumber: order?.orderNumber ?? null, reply: null, repliedAt: null, createdAt: new Date().toISOString() };
  db.supportRequests.unshift({ ...request, userId: user.id });
  await save();
  return ok(request, 201);
}

export async function handleAccount(method, path, { body = {}, headers = {} }) {
  if (!/^\/(users\/me|support)(\/|$)/.test(path) || (method === 'GET' && path === '/users/me')) return null;
  if (method === 'GET' && path === '/support') return ok({ phone: null, email: null, hours: null });
  const db = await load();
  const user = userFromAuth(headers);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Session expired.');
  const route = `${method} ${path}`;
  if (path.startsWith('/support')) return handleSupport(db, user, route, body);
  return user.role === 'customer' ? handleMe(db, user, route, body) : fail(403, 'FORBIDDEN', 'Only customers can change these details in the app.');
}

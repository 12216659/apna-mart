// /auth and /users/me – phone-OTP sign-up and login, password login, password reset and change.
import { Abort, PASSWORD_RE, PHONE_RE, USERNAME_RE, checkPassword, constantTimeEqual, fail, hashPassword, invalid, invalidField, maskPhone, newId, ok, pick, randomDigits, randomHex, settings, sha256, text } from './lib.js';
import { callerAddress, forgetOldLimits, limit } from './limits.js';
import { notify } from './notifications.js';
import { createSession, createUser, endSessions, hasGoodsInHand, loadUser, publicUser, requireUser, suspendedResponse } from './session.js';

const OTP_TTL_S = 300;
const RESEND_AFTER_S = 30;
const MAX_ATTEMPTS = 5;
const MAX_FAILED_LOGINS = 10;
const LOCK_MINUTES = 15;
// Codes cost money and land on real phones: at most this many per number in an hour.
const CODES_PER_HOUR = 10;
const TEMP_PASSWORD_TTL_MS = 72 * 3600 * 1000;
const PHONE_EXISTS_MSG = 'You already have an account with this mobile number. Please login instead.';
const USERNAME_TAKEN_MSG = 'Username already taken. Please choose another username.';

export const phoneExists = () => fail(409, 'PHONE_EXISTS', PHONE_EXISTS_MSG, { fieldErrors: { phone: PHONE_EXISTS_MSG } });
export const usernameTaken = () => fail(409, 'USERNAME_TAKEN', USERNAME_TAKEN_MSG, { fieldErrors: { username: USERNAME_TAKEN_MSG } });

/** Texts other than codes are not sent yet (each needs its own approved template). With the log_sms development switch on they go to the server log. */
export async function sendSms(c, phone, message) {
  if ((await settings(c.db)).logSms) c.log(`[DEV SMS] to ${maskPhone(phone)}: ${message}`);
}

/** Sends the code to the phone (WhatsApp or SMS) when a sender is set up. If that fails, the whole request is undone, so the user can simply try again. */
async function sendCode(c, phone, code) {
  if (!c.sms) return;
  try {
    await c.sms(phone, code, OTP_TTL_S / 60);
  } catch (error) {
    c.log(`Code to ${maskPhone(phone)} failed: ${error?.message || error}`);
    throw new Abort(fail(502, 'SMS_FAILED', 'We could not send the code. Please try again in a moment.'));
  }
}

/**
 * Phone codes are not checked for now: any 6 digits pass and nothing is sent (the owner's choice until WhatsApp is set up).
 * To check them, set CHECK_LOGIN_CODES=true on Render and in the Supabase function's secrets (docs/WHATSAPP_CODES.md).
 * Admin accounts always need the real code; without that, knowing the admin's number would open the Admin Panel.
 */
const mustCheck = async (c, phone) => c.config.checkCodes === true || Boolean(await c.db.one("select 1 as x from app.users where phone = $1 and role = 'admin'", [phone]));

const codeHash = (id, code) => sha256(`${id}:${code}`);

export async function startVerification(c, { userId = null, applicationId = null, phone, purpose }) {
  await forgetOldLimits(c.db);
  await limit(c.db, 'code', phone, CODES_PER_HOUR, 3600);
  const id = newId('ver');
  const code = randomDigits(6);
  const at = Date.now();
  await c.db.q("delete from app.verifications where expires_at < now() - interval '1 day'");
  await c.db.q('insert into app.verifications (id, user_id, application_id, phone, purpose, code_hash, expires_at, resend_at, attempts_left) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [
    id,
    userId,
    applicationId,
    phone,
    purpose,
    await codeHash(id, code),
    new Date(at + OTP_TTL_S * 1000).toISOString(),
    new Date(at + RESEND_AFTER_S * 1000).toISOString(),
    MAX_ATTEMPTS,
  ]);
  await sendSms(c, phone, `${purpose} code: ${code}`);
  if (await mustCheck(c, phone)) await sendCode(c, phone, code);
  // Only while everyone's code is checked: otherwise it would show which numbers are admins.
  const channel = (c.config.checkCodes === true && c.sms?.channel) || null;
  return { verificationId: id, sent: true, phoneMasked: maskPhone(phone), expiresIn: OTP_TTL_S, resendAfter: RESEND_AFTER_S, attemptsLeft: MAX_ATTEMPTS, channel };
}

/**
 * Starts a code for a phone nobody has proved yet. One live code per phone and purpose, with the same
 * cool-down as "resend", so these public endpoints can't be used to flood a number with messages.
 */
export async function startPhoneVerification(c, options) {
  const key = [options.phone, options.purpose];
  await c.db.q('select pg_advisory_xact_lock(hashtext($1))', [`otp:${key.join(':')}`]);
  const live = await c.db.one('select max(resend_at) as at from app.verifications where phone = $1 and purpose = $2', key);
  const wait = live?.at ? new Date(live.at).getTime() - Date.now() : 0;
  if (wait > 0) return { response: tooSoon(wait) };
  await c.db.q('delete from app.verifications where phone = $1 and purpose = $2', key);
  return { otp: await startVerification(c, options) };
}

const tooSoon = (wait) => fail(429, 'OTP_RESEND_TOO_SOON', 'Please wait before requesting another code.', { details: { retryAfter: Math.ceil(wait / 1000) } });
const expired = () => fail(410, 'VERIFICATION_EXPIRED', 'This verification has expired. Please start again.');

/** Null when the code is right; otherwise the error (a wrong try is counted). The caller has locked the row. */
async function checkCode(c, v, code) {
  const { db } = c;
  if (!v) return expired();
  if (new Date(v.expires_at) < new Date()) return fail(410, 'OTP_EXPIRED', 'This code has expired. Request a new one.');
  if (/^\d{6}$/.test(String(code ?? '')) && !(await mustCheck(c, v.phone))) return null;
  const tooMany = fail(429, 'OTP_ATTEMPTS_EXCEEDED', 'Too many wrong attempts. Request a new code.');
  if (v.attempts_left <= 0) return tooMany;
  if (constantTimeEqual(await codeHash(v.id, String(code ?? '')), v.code_hash)) return null;
  await db.q('update app.verifications set attempts_left = attempts_left - 1 where id = $1', [v.id]);
  const left = v.attempts_left - 1;
  return left <= 0 ? tooMany : fail(400, 'OTP_INVALID', 'Incorrect code.', { details: { attemptsLeft: left } });
}
const lockVerification = (db, id) => db.one('select * from app.verifications where id = $1 for update', [text(id)]);
const dropVerification = (db, id) => db.q('delete from app.verifications where id = $1', [id]);

/** Codes of a signed-in account (profile.js). They are never accepted by the public /auth/otp/verify. */
const ACCOUNT_PURPOSES = ['change_phone', 'set_password', 'delete_account'];
/** Uses up a code sent to this user for this purpose → { verification } or { error }. */
export async function takeCode(c, { verificationId, code }, purpose, userId) {
  const { db } = c;
  const v = await lockVerification(db, verificationId);
  if (!v || v.purpose !== purpose || v.user_id !== userId) return { error: expired() };
  const error = await checkCode(c, v, code);
  if (error) return { error };
  await dropVerification(db, v.id);
  return { verification: v };
}

/** OTP purposes handled by other modules: purpose → async (c, verification) => response. */
const verifyHandlers = {};
export const onVerified = (purpose, fn) => {
  verifyHandlers[purpose] = fn;
};

async function signIn(c, user, status = 200) {
  await c.db.q('update app.users set last_login_at = now(), failed_logins = 0, locked_until = null where id = $1', [user.id]);
  return ok({ ...(await createSession(c.db, user.id)), user: publicUser(user) }, status);
}
/** Suspended accounts can't log in, except a partner who still has a customer's order in hand. */
const blockedFromLogin = async (db, user) => user.status === 'suspended' && !(user.role === 'delivery' && (await hasGoodsInHand(db, user.id)));

/** One-time password for an approved shopkeeper. Only its hash is stored; every session ends. */
export async function issueTemporaryPassword(db, userId) {
  let temporaryPassword;
  do temporaryPassword = pick('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', 12);
  while (!PASSWORD_RE.test(temporaryPassword));
  const expiresAt = new Date(Date.now() + TEMP_PASSWORD_TTL_MS).toISOString();
  await db.q('update app.users set password_hash = $2, must_change_password = true, temp_password_expires_at = $3, failed_logins = 0, locked_until = null where id = $1', [userId, await hashPassword(temporaryPassword), expiresAt]);
  await endSessions(db, userId);
  return { temporaryPassword, expiresAt };
}

export async function setPassword(db, userId, password) {
  await db.q('update app.users set password_hash = $2, must_change_password = false, temp_password_expires_at = null, failed_logins = 0, locked_until = null where id = $1', [userId, await hashPassword(password)]);
  await endSessions(db, userId);
}

const welcome = (db, user) => notify(db, user.id, 'welcome', { title: 'Welcome to SamiBaz', body: `Hi ${user.full_name}, your account is ready.`, params: { name: user.full_name } });

async function registerWithOtp(c) {
  const { db, body } = c;
  const username = text(body.username).toLowerCase();
  const e = {};
  if (text(body.fullName).length < 2 || text(body.fullName).length > 60) e.fullName = 'Enter your full name.';
  if (!USERNAME_RE.test(username)) e.username = 'Invalid username.';
  if (body.acceptedTerms !== true) e.acceptedTerms = 'Accept the Privacy Policy and Terms to continue.';
  if (Object.keys(e).length) return invalid(e);
  const v = await lockVerification(db, body.verificationId);
  if (v && (v.purpose !== 'register' || v.phone !== body.phone)) return expired();
  // Checked before the code so a taken username never uses up the OTP.
  if (await db.one('select 1 as x from app.users where username = $1 and not (phone = $2 and not phone_verified)', [username, text(body.phone)])) return usernameTaken();
  const wrong = await checkCode(c, v, body.code);
  if (wrong) return wrong;
  await dropVerification(db, v.id);
  // An older sign-up that never proved this number does not block its real owner.
  await db.q("delete from app.users where phone = $1 and not phone_verified and role = 'customer'", [v.phone]);
  if (await db.one('select 1 as x from app.users where phone = $1', [v.phone])) return phoneExists();
  const user = await createUser(db, { role: 'customer', status: 'active', fullName: text(body.fullName), username, phone: v.phone, phoneVerified: true, acceptedTermsAt: new Date().toISOString() });
  await welcome(db, user);
  return signIn(c, user, 201);
}

/** Checks shared by the password sign-ups (customer and delivery partner). */
export async function accountProblem(db, body, extra = {}) {
  const username = text(body.username).toLowerCase();
  const e = { ...extra };
  if (text(body.fullName).length < 2 || text(body.fullName).length > 60) e.fullName = 'Enter your full name.';
  if (!USERNAME_RE.test(username)) e.username = 'Invalid username.';
  if (!PHONE_RE.test(body.phone || '')) e.phone = 'Enter a valid mobile number.';
  if (!PASSWORD_RE.test(body.password || '')) e.password = 'Password too weak.';
  if (Object.keys(e).length) return invalid(e);
  if (await db.one('select 1 as x from app.users where username = $1', [username])) return usernameTaken();
  if (await db.one('select 1 as x from app.users where phone = $1', [body.phone])) return phoneExists();
  return null;
}

async function login(c) {
  const { db, body } = c;
  const id = text(body.identifier).toLowerCase();
  const phone = /^\d{10}$/.test(id) ? `+91${id}` : id;
  const user = (await loadUser(db, 'username', id)) || (await loadUser(db, 'phone', phone));
  if (user?.locked_until && new Date(user.locked_until) > new Date()) return fail(429, 'RATE_LIMITED', `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes or reset your password.`);
  if (!(await checkPassword(user?.password_hash, body.password)) || !user) {
    if (user) {
      await db.q(
        `update app.users set failed_logins = case when failed_logins + 1 >= ${MAX_FAILED_LOGINS} then 0 else failed_logins + 1 end,
         locked_until = case when failed_logins + 1 >= ${MAX_FAILED_LOGINS} then now() + interval '${LOCK_MINUTES} minutes' end where id = $1`,
        [user.id]
      );
    }
    return fail(401, 'INVALID_CREDENTIALS', 'Incorrect username/phone or password.');
  }
  if (await blockedFromLogin(db, user)) return suspendedResponse(user);
  if (user.must_change_password && user.temp_password_expires_at && new Date(user.temp_password_expires_at) < new Date()) {
    return fail(403, 'TEMP_PASSWORD_EXPIRED', 'Your temporary password has expired. Ask the SamiBaz team to reset your access.');
  }
  if (!user.phone_verified) {
    const otp = await startVerification(c, { userId: user.id, phone: user.phone, purpose: 'login' });
    return fail(403, 'PHONE_NOT_VERIFIED', 'Please verify your mobile number to continue.', { details: otp });
  }
  return signIn(c, user);
}

async function verifyOtp(c) {
  const { db, body } = c;
  const v = await lockVerification(db, body.verificationId);
  // A sign-up code is only ever used by POST /auth/register, together with the account details.
  if (v?.purpose === 'register' || ACCOUNT_PURPOSES.includes(v?.purpose)) return expired();
  const wrong = await checkCode(c, v, body.code);
  if (wrong) return wrong;
  await dropVerification(db, v.id);
  if (verifyHandlers[v.purpose]) return verifyHandlers[v.purpose](c, v);
  if (v.purpose === 'reset') {
    const resetToken = `rst_${randomHex(32)}`;
    if (v.user_id) {
      await db.q("insert into app.one_time_tokens (token_hash, kind, subject_id, expires_at) values ($1, 'password_reset', $2, now() + interval '10 minutes')", [await sha256(resetToken), v.user_id]);
    }
    return ok({ resetToken });
  }
  const user = v.purpose === 'phone_login' ? await loadUser(db, 'phone', v.phone) : await loadUser(db, 'id', v.user_id);
  if (!user) return v.purpose === 'phone_login' ? fail(404, 'NO_ACCOUNT', 'There is no account with this mobile number. Create one to continue.') : expired();
  if (await blockedFromLogin(db, user)) return suspendedResponse(user);
  await db.q('update app.users set phone_verified = true where id = $1', [user.id]);
  if (!user.phone_verified && user.role === 'customer') await welcome(db, user);
  return signIn(c, { ...user, phone_verified: true });
}

async function changePassword(c) {
  const user = await requireUser(c);
  const { db, body } = c;
  if (!(await checkPassword(user.password_hash, body.currentPassword))) {
    return fail(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.', { fieldErrors: { currentPassword: 'Your current password is incorrect.' } });
  }
  const next = String(body.newPassword || '');
  if (!PASSWORD_RE.test(next)) return invalidField('newPassword', 'Password too weak.');
  if (await checkPassword(user.password_hash, next)) return invalidField('newPassword', 'Choose a password different from the current one.');
  await setPassword(db, user.id, next); // ends every session; this device gets a fresh one
  return ok({ ...(await createSession(db, user.id)), user: publicUser({ ...user, must_change_password: false }) });
}

/** path → [most requests, within seconds] */
const ADDRESS_LIMITS = {
  '/auth/login': [300, 900],
  '/auth/register': [100, 3600],
  '/auth/otp/request': [100, 3600],
  '/auth/password/forgot': [100, 3600],
};

export async function handleAuth(c) {
  const { db, body, query, method, path } = c;
  if (method === 'GET' && path === '/users/me') return ok(publicUser(await requireUser(c)));
  if (!path.startsWith('/auth/')) return null;

  // Per address as well, so one machine can't work through many numbers or accounts.
  if (method === 'POST' && ADDRESS_LIMITS[path]) await limit(db, path, callerAddress(c), ...ADDRESS_LIMITS[path]);

  switch (`${method} ${path}`) {
    case 'GET /auth/username-available': {
      const u = text(query.username).toLowerCase();
      if (!USERNAME_RE.test(u)) return invalidField('username', 'Invalid username.');
      return ok({ available: !(await db.one('select 1 as x from app.users where username = $1', [u])) });
    }

    case 'POST /auth/otp/request': {
      const purpose = ['register', 'phone_login'].includes(body.purpose) ? body.purpose : null;
      if (!purpose) return fail(400, 'VALIDATION_ERROR', 'Unknown purpose.');
      if (!PHONE_RE.test(body.phone || '')) return invalidField('phone', 'Enter a valid mobile number.');
      if (purpose === 'register' && (await db.one("select 1 as x from app.users where phone = $1 and (phone_verified or role <> 'customer')", [body.phone]))) return phoneExists();
      // A login code is "sent" whether or not the number has an account (no account enumeration).
      const started = await startPhoneVerification(c, { phone: body.phone, purpose });
      return started.response || ok(started.otp);
    }

    case 'POST /auth/register': {
      if (body.verificationId) return registerWithOtp(c);
      const problem = await accountProblem(db, body);
      if (problem) return problem;
      const user = await createUser(db, { role: 'customer', status: 'active', fullName: text(body.fullName), username: text(body.username).toLowerCase(), phone: body.phone, passwordHash: await hashPassword(body.password) });
      return ok(await startVerification(c, { userId: user.id, phone: user.phone, purpose: 'signup' }), 201);
    }

    case 'POST /auth/otp/resend': {
      const v = await lockVerification(db, body.verificationId);
      if (!v) return expired();
      const wait = new Date(v.resend_at).getTime() - Date.now();
      if (wait > 0) return tooSoon(wait);
      await dropVerification(db, v.id);
      return ok(await startVerification(c, { userId: v.user_id, applicationId: v.application_id, phone: v.phone, purpose: v.purpose }));
    }

    case 'POST /auth/otp/verify':
      return verifyOtp(c);
    case 'POST /auth/login':
      return login(c);
    case 'POST /auth/google':
      return fail(501, 'GOOGLE_NOT_AVAILABLE', 'Google sign-in is not available yet.');

    case 'POST /auth/password/forgot': {
      if (!PHONE_RE.test(body.phone || '')) return invalidField('phone', 'Enter a valid mobile number.');
      const user = await loadUser(db, 'phone', body.phone); // the answer is the same either way
      const started = await startPhoneVerification(c, { userId: user?.id ?? null, phone: body.phone, purpose: 'reset' });
      return started.response || ok(started.otp);
    }

    case 'POST /auth/password/reset': {
      if (!PASSWORD_RE.test(body.newPassword || '')) return invalidField('newPassword', 'Password too weak.');
      const r = await db.one("delete from app.one_time_tokens where token_hash = $1 and kind = 'password_reset' and expires_at > now() returning subject_id", [await sha256(text(body.resetToken))]);
      if (!r) return fail(410, 'RESET_TOKEN_EXPIRED', 'This reset link has expired. Please start again.');
      await setPassword(db, r.subject_id, body.newPassword);
      return ok({ ok: true });
    }

    case 'POST /auth/password/change':
      return changePassword(c);

    case 'POST /auth/refresh': {
      const s = await db.one('delete from app.sessions where refresh_hash = $1 and refresh_expires_at > now() returning user_id', [await sha256(text(body.refreshToken))]);
      const user = s && (await loadUser(db, 'id', s.user_id));
      if (!user || (await blockedFromLogin(db, user))) return fail(401, 'UNAUTHORIZED', 'Session expired.');
      return ok(await createSession(db, user.id));
    }

    case 'POST /auth/logout':
      await db.q('delete from app.sessions where refresh_hash = $1', [await sha256(text(body.refreshToken))]);
      return ok({ ok: true });

    default:
      return null;
  }
}

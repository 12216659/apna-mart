// /users/me changes – a customer's own name, username, photo, mobile number, password and account deletion.
// GET /users/me is in auth.js. Anything that could lock the owner out needs a code sent to their phone.
import { ACTIVE_STATUSES, PASSWORD_RE, PHONE_RE, USERNAME_RE, fail, invalid, invalidField, ok, sqlList, text, uploadImage } from './lib.js';
import { phoneExists, setPassword, startPhoneVerification, takeCode, usernameTaken } from './auth.js';
import { createSession, endSessions, loadUser, publicUser, requireRole } from './session.js';

const USERNAME_COOLDOWN_DAYS = 30;
const DELETED_REASON = 'Deleted by the customer.';
const OPEN = sqlList(['pending_payment', ...ACTIVE_STATUSES]);

const fresh = async (db, id) => ok(publicUser(await loadUser(db, 'id', id)));

async function updateProfile(c, user) {
  const { db, body } = c;
  const e = {};
  const fullName = 'fullName' in body ? text(body.fullName) : user.full_name;
  const username = 'username' in body ? text(body.username).toLowerCase() : user.username;
  const renamed = username !== user.username;
  if (fullName.length < 2 || fullName.length > 60) e.fullName = 'Enter your full name.';
  if (renamed && !USERNAME_RE.test(username)) e.username = 'Invalid username.';
  if (Object.keys(e).length) return invalid(e);
  if (renamed) {
    const again = user.username_changed_at && new Date(user.username_changed_at).getTime() + USERNAME_COOLDOWN_DAYS * 86400000;
    if (again > Date.now()) {
      const message = `You can change your username once every ${USERNAME_COOLDOWN_DAYS} days.`;
      return fail(409, 'USERNAME_CHANGE_TOO_SOON', message, { fieldErrors: { username: message }, details: { availableAt: new Date(again).toISOString() } });
    }
    if (await db.one('select 1 as x from app.users where username = $1', [username])) return usernameTaken();
  }
  await db.q('update app.users set full_name = $2, username = $3, username_changed_at = case when $4 then now() else username_changed_at end where id = $1', [user.id, fullName, username, renamed]);
  return fresh(db, user.id);
}

async function setAvatar(c, user, url) {
  await c.db.q('update app.users set avatar_url = $2 where id = $1', [user.id, url]);
  if (user.avatar_url) await c.storage.remove(user.avatar_url);
  return fresh(c.db, user.id);
}

/** The new number is proved first; only then does its owner learn whether another account uses it. */
async function confirmPhone(c, user) {
  const { db, body } = c;
  const { error, verification: v } = await takeCode(db, body, 'change_phone', user.id);
  if (error) return error;
  await db.q("delete from app.users where phone = $1 and not phone_verified and role = 'customer'", [v.phone]); // a sign-up that never proved it
  if (await db.one('select 1 as x from app.users where phone = $1 and id <> $2', [v.phone, user.id])) return phoneExists();
  await db.q('update app.users set phone = $2, phone_verified = true where id = $1', [user.id, v.phone]);
  await endSessions(db, user.id); // whoever held the old number is signed out; this device continues
  return ok({ ...(await createSession(db, user.id)), user: publicUser(await loadUser(db, 'id', user.id)) });
}

/** First password of an account made with a phone code. Later changes use /auth/password/change. */
async function firstPassword(c, user) {
  const { db, body } = c;
  if (user.password_hash) return fail(409, 'PASSWORD_EXISTS', 'This account already has a password. Change it with your current password.');
  if (!PASSWORD_RE.test(body.newPassword || '')) return invalidField('newPassword', 'Password too weak.');
  const { error } = await takeCode(db, body, 'set_password', user.id);
  if (error) return error;
  await setPassword(db, user.id, body.newPassword);
  return ok({ ...(await createSession(db, user.id)), user: publicUser(await loadUser(db, 'id', user.id)) });
}

const openOrders = async (db, userId) => (await db.one(`select count(*)::int as n from app.orders where user_id = $1 and status in (${OPEN})`, [userId])).n;
const ordersFirst = (n) => fail(409, 'ACTIVE_ORDERS', 'You have an order in progress. Delete your account once it is finished or cancelled.', { details: { count: n } });

/** Removes everything that identifies the person. Orders stay, without the exact address, for the shops' accounts. */
async function deleteAccount(c, user) {
  const { db, body } = c;
  await db.q('select pg_advisory_xact_lock(hashtext($1))', [`order:${user.id}`]); // the same lock as placing an order
  const n = await openOrders(db, user.id);
  if (n) return ordersFirst(n);
  const { error } = await takeCode(db, body, 'delete_account', user.id);
  if (error) return error;

  await endSessions(db, user.id);
  for (const table of ['addresses', 'carts', 'favourite_stores', 'favourite_products', 'notifications', 'notification_prefs', 'devices', 'verifications', 'idempotency_keys', 'support_requests']) {
    await db.q(`delete from app.${table} where user_id = $1`, [user.id]);
  }
  await db.q('delete from app.one_time_tokens where subject_id = $1', [user.id]);
  await db.q("update app.orders set address = address - array['id', 'house', 'street', 'landmark', 'latitude', 'longitude'], instructions = null where user_id = $1", [user.id]);
  await db.q(
    `update app.users set full_name = 'Deleted customer', username = null, phone = 'deleted:' || id, phone_verified = false, email = null, avatar_url = null, password_hash = null,
       status = 'suspended', status_reason = $2, status_changed_at = now(), deleted_at = now() where id = $1`,
    [user.id, DELETED_REASON]
  );
  if (user.avatar_url) await c.storage.remove(user.avatar_url);
  return ok({ deleted: true });
}

const CODE_PURPOSES = ['set_password', 'delete_account'];

export async function handleProfile(c) {
  const { db, method, path, body } = c;
  if (!/^\/users\/me(\/|$)/.test(path) || method === 'GET') return null;
  const user = await requireRole(c, 'customer', 'Only customers can change these details in the app.');

  switch (`${method} ${path}`) {
    case 'PATCH /users/me':
      return updateProfile(c, user);
    case 'POST /users/me/avatar': {
      const uploaded = await uploadImage(c, 'avatars');
      return uploaded.body.error ? uploaded : setAvatar(c, user, uploaded.body.data.imageUrl);
    }
    case 'DELETE /users/me/avatar':
      return setAvatar(c, user, null);

    // A code to the number already on the account.
    case 'POST /users/me/code': {
      if (!CODE_PURPOSES.includes(body.purpose)) return fail(400, 'VALIDATION_ERROR', 'Unknown purpose.');
      if (body.purpose === 'delete_account') {
        const n = await openOrders(db, user.id);
        if (n) return ordersFirst(n);
      }
      const started = await startPhoneVerification(c, { userId: user.id, phone: user.phone, purpose: body.purpose });
      return started.response || ok(started.otp);
    }
    // A code to the new number.
    case 'POST /users/me/phone': {
      if (!PHONE_RE.test(body.phone || '')) return invalidField('phone', 'Enter a valid mobile number.');
      if (body.phone === user.phone) return invalidField('phone', 'This is already your mobile number.');
      const started = await startPhoneVerification(c, { userId: user.id, phone: body.phone, purpose: 'change_phone' });
      return started.response || ok(started.otp);
    }
    case 'POST /users/me/phone/confirm':
      return confirmPhone(c, user);
    case 'POST /users/me/password':
      return firstPassword(c, user);
    case 'POST /users/me/delete':
      return deleteAccount(c, user);
    default:
      return null;
  }
}

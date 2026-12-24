// Who is calling? Every request is checked against the database, so ending a session or suspending an
// account takes effect on the very next request – there is no token that stays valid until it expires.
import { Abort, fail, iso, maskPhone, newId, randomHex, sha256 } from './lib.js';

const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 3600 * 1000;

export async function createSession(db, userId) {
  const accessToken = `acc_${randomHex(32)}`;
  const refreshToken = `ref_${randomHex(32)}`;
  const at = Date.now();
  await db.q('delete from app.sessions where user_id = $1 and refresh_expires_at < now()', [userId]);
  await db.q('insert into app.sessions (user_id, access_hash, access_expires_at, refresh_hash, refresh_expires_at) values ($1, $2, $3, $4, $5)', [
    userId,
    await sha256(accessToken),
    new Date(at + ACCESS_TTL_MS).toISOString(),
    await sha256(refreshToken),
    new Date(at + REFRESH_TTL_MS).toISOString(),
  ]);
  return { accessToken, refreshToken };
}
export const endSessions = (db, userId) => db.q('delete from app.sessions where user_id = $1', [userId]);

export const suspendedResponse = (user) =>
  fail(403, 'ACCOUNT_SUSPENDED', `This account is suspended.${user.status_reason ? ` Reason: ${user.status_reason}.` : ''} Please contact support.`, { details: { reason: user.status_reason ?? null } });

// A partner suspended while carrying a customer's order may finish that one delivery and nothing else.
export const hasGoodsInHand = async (db, userId) => Boolean(await db.one("select 1 as x from app.orders where partner_id = $1 and status in ('picked_up', 'out_for_delivery')", [userId]));
const FINISHING = [/^GET \/users\/me$/, /^GET \/delivery\//, /^POST \/delivery\/location$/, /^POST \/delivery\/assignments\/[^/]+\/deliver$/, /^\w+ \/notifications/];

/** The signed-in user, or null. Suspended users count as signed out (except for the case above). */
export async function currentUser(c) {
  if (c.userLoaded) return c.user;
  c.userLoaded = true;
  c.user = null;
  const token = /^Bearer (.+)$/.exec(c.headers.authorization || '')?.[1];
  if (!token) return null;
  const user = await c.db.one(
    `select u.*, s.id as store_id from app.sessions x join app.users u on u.id = x.user_id left join app.stores s on s.owner_id = u.id
     where x.access_hash = $1 and x.access_expires_at > now()`,
    [await sha256(token)]
  );
  if (!user) return null;
  if (user.status === 'suspended') {
    if (user.role !== 'delivery' || !(await hasGoodsInHand(c.db, user.id))) return null;
    if (!FINISHING.some((re) => re.test(`${c.method} ${c.path}`))) throw new Abort(suspendedResponse(user));
  }
  c.user = user;
  return user;
}
export async function requireUser(c) {
  const user = await currentUser(c);
  if (!user) throw new Abort(fail(401, 'UNAUTHORIZED', 'Session expired.'));
  return user;
}
export async function requireRole(c, role, message) {
  const user = await requireUser(c);
  if (user.role !== role) throw new Abort(fail(403, 'FORBIDDEN', message));
  return user;
}

/** pending / rejected are about approval; active and suspended accounts were both approved. */
export const approvalStatus = (u) => (u.status === 'pending' || u.status === 'rejected' ? u.status : 'approved');

export const publicUser = (u) => ({
  id: u.id,
  fullName: u.full_name,
  username: u.username,
  phone: u.phone,
  phoneMasked: maskPhone(u.phone),
  phoneVerified: u.phone_verified,
  email: u.email,
  avatarUrl: u.avatar_url,
  role: u.role,
  storeId: u.store_id == null ? null : String(u.store_id),
  status: u.status,
  approvalStatus: approvalStatus(u),
  approvalNote: u.status === 'rejected' ? u.status_reason : null,
  suspended: u.status === 'suspended',
  mustChangePassword: u.must_change_password,
  hasPassword: Boolean(u.password_hash),
  createdAt: iso(u.created_at),
});

/** `where` is one of our own column names, never user input. */
export const loadUser = (db, where, value) => db.one(`select u.*, s.id as store_id from app.users u left join app.stores s on s.owner_id = u.id where u.${where} = $1`, [value]);

export async function createUser(db, u) {
  const id = newId('usr');
  await db.q(
    `insert into app.users (id, role, status, full_name, username, phone, phone_verified, email, password_hash, accepted_terms_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [id, u.role, u.status, u.fullName, u.username ?? null, u.phone, Boolean(u.phoneVerified), u.email ?? null, u.passwordHash ?? null, u.acceptedTermsAt ?? null]
  );
  return loadUser(db, 'id', id);
}

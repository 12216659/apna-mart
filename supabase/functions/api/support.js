// /support – how to reach Apna Mart, and a customer's questions and feedback with the team's answers.
// /admin/support – the team's side (called from handleAdmin, which has already checked the role).
import { audit, fail, invalid, invalidField, iso, maskPhone, newId, notFound, ok, paged, paging, pick, settings, text } from './lib.js';
import { limit } from './limits.js';
import { notify } from './notifications.js';
import { requireUser } from './session.js';

const TOPICS = ['order', 'payment', 'account', 'feedback', 'other'];
const STATUSES = ['open', 'answered', 'closed'];
const MAX_PER_DAY = 10;

const SELECT = `select r.*, o.order_number, u.full_name as customer_name, u.phone as customer_phone, count(*) over () as total
  from app.support_requests r join app.users u on u.id = r.user_id left join app.orders o on o.id = r.order_id`;
const view = (r) => ({
  id: r.id,
  reference: r.reference,
  topic: r.topic,
  message: r.message,
  status: r.status,
  orderId: r.order_id,
  orderNumber: r.order_number,
  reply: r.reply,
  repliedAt: iso(r.replied_at),
  createdAt: iso(r.created_at),
});
const adminView = (r) => ({ ...view(r), customer: { id: r.user_id, name: r.customer_name, phoneMasked: maskPhone(r.customer_phone) } });

async function create(c, user) {
  const { db, body } = c;
  const message = text(body.message);
  const e = {};
  if (!TOPICS.includes(body.topic)) e.topic = 'Choose what this is about.';
  if (message.length < 10 || message.length > 1000) e.message = 'Write 10–1000 characters.';
  if (Object.keys(e).length) return invalid(e);
  const orderId = text(body.orderId) || null;
  if (orderId && !(await db.one('select 1 as x from app.orders where id = $1 and user_id = $2', [orderId, user.id]))) return notFound('Order not found.');
  await limit(db, 'support', user.id, MAX_PER_DAY, 86400);
  const id = newId('sup');
  await db.q('insert into app.support_requests (id, reference, user_id, order_id, topic, message) values ($1, $2, $3, $4, $5, $6)', [id, `SR-${pick('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8)}`, user.id, orderId, body.topic, message]);
  return ok(view(await db.one(`${SELECT} where r.id = $1`, [id])), 201);
}

export async function handleSupport(c) {
  const { db, method, path, query } = c;
  if (!/^\/support(\/|$)/.test(path)) return null;
  if (method === 'GET' && path === '/support') {
    const { support } = await settings(db);
    return ok(support);
  }
  if (path !== '/support/requests') return null;
  const user = await requireUser(c);
  if (method === 'POST') return create(c, user);
  if (method !== 'GET') return null;
  const page = paging(query);
  return ok(paged(await db.q(`${SELECT} where r.user_id = $1 order by r.created_at desc, r.id limit $2 offset $3`, [user.id, page.pageSize, page.offset]), page, view));
}

export async function handleAdminSupport(c, admin) {
  const { db, method, path, body, query } = c;
  if (method === 'GET' && path === '/admin/support') {
    const status = [...STATUSES, 'all'].includes(query.status) ? query.status : 'open';
    const page = paging(query);
    return ok(paged(await db.q(`${SELECT} where ($1 = 'all' or r.status = $1) order by r.created_at, r.id limit $2 offset $3`, [status, page.pageSize, page.offset]), page, adminView));
  }
  const m = /^\/admin\/support\/([^/]+)(?:\/(reply|close))?$/.exec(path);
  if (!m) return null;
  const load = () => db.one(`${SELECT} where r.id = $1`, [decodeURIComponent(m[1])]);
  if (method === 'POST') await db.q('select 1 from app.support_requests where id = $1 for update', [decodeURIComponent(m[1])]);
  const r = await load();
  if (!r) return notFound('Request not found.');
  if (method === 'GET' && !m[2]) return ok(adminView(r));
  if (method !== 'POST' || !m[2]) return null;
  if (r.status === 'closed') return fail(409, 'ALREADY_CLOSED', 'This request is closed.');

  if (m[2] === 'close') await db.q("update app.support_requests set status = 'closed' where id = $1", [r.id]);
  else {
    const reply = text(body.reply);
    if (reply.length < 3 || reply.length > 1000) return invalidField('reply', 'Write 3–1000 characters.');
    await db.q("update app.support_requests set status = 'answered', reply = $2, replied_at = now(), replied_by = $3 where id = $1", [r.id, reply, admin.id]);
    await notify(db, r.user_id, 'support_reply', { title: 'Reply from support', body: `Apna Mart answered your request ${r.reference}.`, params: { reference: r.reference }, data: { route: 'Help' } });
  }
  await audit(db, admin.id, `support_${m[2]}`, 'support_request', r.id);
  return ok(adminView(await load()));
}

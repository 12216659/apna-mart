// Online payments and refunds. These requests wait for PhonePe, so unlike all others they do not run in one
// transaction: each step is a short one of its own, and no row stays locked while PhonePe answers.
// Whatever brings news (webhook, the open payment page, the background check), PhonePe is asked for the
// truth and `settlePayment` / `settleRefund` records it. Both can run any number of times.
import { audit, fail, newId, notFound, ok } from './lib.js';
import { signalChange } from './live.js';
import { notify } from './notifications.js';
import { confirmPayment, isPrepaid, loadOrder, paymentView, setPayment } from './orders.js';
import { requireRole, requireUser } from './session.js';

const PAGE_SECONDS = 600; // how long PhonePe's page stays open
const GRACE_SECONDS = 60; // a payment made in the last second still has to be confirmed
const MAX_ATTEMPTS = 5; // tries per order, so it can't hold the shop's stock for ever
const SWEEP_EVERY_MS = 20_000;
const BATCH = 5;

export function createPayments({ root, gateway, config, live, log }) {
  const problem = (what, error) => log(`Payment ${what}: ${error?.message || error}`);
  /** Runs one change of an order; everyone it concerns refreshes at once. */
  async function change(orderId, fn) {
    const result = await root.tx(async (db) => fn(db, await loadOrder(db, 'o.id = $1', [orderId], { lock: true })));
    await signalChange(root, live, config, `/orders/${orderId}/payment/confirm`, log);
    return result;
  }

  // -------------------------------------------------------------- what PhonePe says
  async function settlePayment({ id, order_id: orderId }, result) {
    if (result.state !== 'COMPLETED' && result.state !== 'FAILED') return;
    await change(orderId, async (db, o) => {
      const a = await db.one('select * from app.payment_attempts where id = $1 for update', [id]);
      if (a.status === 'paid') return;
      if (result.state === 'FAILED') {
        if (a.status === 'failed') return;
        await db.q("update app.payment_attempts set status = 'failed', error = $2 where id = $1", [id, result.error]);
        if (o.status === 'pending_payment' && o.payment.status === 'pending') await setPayment(db, o, { ...o.payment, status: 'failed' });
        return;
      }
      if (result.amount !== Number(a.amount)) {
        log(`Payment ${id}: PhonePe reports another amount (${result.amount} instead of ${a.amount} paise). The order was not placed; check it in PhonePe's dashboard.`);
        return;
      }
      await db.q("update app.payment_attempts set status = 'paid', error = null, transaction_id = $2, paid_at = now() where id = $1", [id, result.transactionId]);
      const reference = result.transactionId || id;
      if (o.status === 'pending_payment') {
        await confirmPayment({ db, config, log }, o, reference);
        return;
      }
      // Too late (cancelled, expired) or paid twice: the money has to go back.
      await db.q("update app.payment_attempts set refund_status = 'requested', refund_requested_at = now() where id = $1", [id]);
      if (o.payment.status !== 'paid') await setPayment(db, o, { ...o.payment, status: 'refund_pending', reference, amountDue: 0, paidAt: new Date().toISOString(), refundRequestedAt: new Date().toISOString() });
      await notify(db, o.user_id, 'payment_late', { title: 'Payment will be refunded', body: `Your payment for order ${o.order_number} came after the order was closed. It will be refunded.`, params: { number: o.order_number }, data: { orderId: o.id } });
    });
  }

  async function settleRefund({ id, order_id: orderId, refund_id: refundId }, result) {
    if (result.state !== 'COMPLETED' && result.state !== 'FAILED') return;
    await change(orderId, async (db, o) => {
      const a = await db.one("select * from app.payment_attempts where id = $1 and refund_id = $2 and refund_status = 'processing' for update", [id, refundId]);
      if (!a) return;
      if (result.state === 'FAILED') {
        await db.q("update app.payment_attempts set refund_status = 'failed', refund_error = $2 where id = $1", [id, result.error || 'No reason given.']);
        return;
      }
      await db.q("update app.payment_attempts set refund_status = 'done', refund_error = null, refunded_at = now() where id = $1", [id]);
      if (o.payment.status === 'refund_pending') await setPayment(db, o, { ...o.payment, status: 'refunded', refundedAt: new Date().toISOString() });
      const amount = Number(a.amount) / 100;
      await notify(db, o.user_id, 'payment_refunded', { title: 'Refund sent', body: `₹${amount} for order ${o.order_number} is on its way back to you.`, params: { number: o.order_number, amount }, data: { orderId: o.id } });
    });
  }

  // -------------------------------------------------------------- asking PhonePe
  /** Asks about a payment, unless someone else did so in the last `seconds`. */
  async function checkPayment(id, seconds = 0) {
    const [a] = await root.q("update app.payment_attempts set checked_at = now() where id = $1 and status in ('pending', 'failed') and (checked_at is null or checked_at <= now() - make_interval(secs => $2)) returning id, order_id", [id, seconds]);
    if (a) await settlePayment(a, await gateway.status(id));
  }
  async function checkRefund(refundId, seconds = 0) {
    const [a] = await root.q("update app.payment_attempts set refund_checked_at = now() where refund_id = $1 and refund_status = 'processing' and (refund_checked_at is null or refund_checked_at <= now() - make_interval(secs => $2)) returning id, order_id, refund_id", [refundId, seconds]);
    if (!a) return;
    const result = await gateway.refundStatus(refundId).catch((error) => {
      if (!error.refused) throw error;
      return { state: 'FAILED', error: error.message }; // PhonePe has no such refund: it never arrived
    });
    await settleRefund(a, result);
  }

  /** Payments and refunds nobody is waiting for on screen, in case their webhook got lost. */
  async function sweep() {
    const open = await root.q(`select id from app.payment_attempts where status = 'pending' and checked_at <= now() - interval '1 minute' and created_at > now() - interval '3 days' order by checked_at limit ${BATCH}`);
    const refunds = await root.q(`select refund_id from app.payment_attempts where refund_status = 'processing' and refund_checked_at <= now() - interval '2 minutes' order by refund_checked_at limit ${BATCH}`);
    await Promise.all([...open.map((a) => checkPayment(a.id, 60).catch((e) => problem(a.id, e))), ...refunds.map((a) => checkRefund(a.refund_id, 120).catch((e) => problem(a.refund_id, e)))]);
  }
  let lastSweep = 0;
  /** True when it is time for the next background check. */
  function due() {
    if (Date.now() - lastSweep < SWEEP_EVERY_MS) return false;
    lastSweep = Date.now();
    return true;
  }

  // -------------------------------------------------------------- requests
  async function webhook(c) {
    const about = await gateway.webhook(c.headers, c.body);
    if (!about) return fail(401, 'UNAUTHENTICATED', 'Wrong webhook sign-in.');
    try {
      if (about.refundId) await checkRefund(about.refundId);
      else if (about.paymentId) await checkPayment(about.paymentId);
    } catch (error) {
      problem('webhook', error);
      return fail(503, 'PAYMENT_GATEWAY_FAILED', 'Please send this again.');
    }
    return ok({ received: true });
  }

  /** Opens PhonePe's page for an order, or returns the one that is already open. */
  async function start(c, orderId) {
    const user = await requireUser(c);
    const mine = (db) => loadOrder(db, 'o.id = $1 and o.user_id = $2', [orderId, user.id], { lock: true });
    const view = async (o) => ok(await paymentView(root, o, { gateway }));
    const seen = await root.one("select a.id from app.payment_attempts a join app.orders o on o.id = a.order_id where o.id = $1 and o.user_id = $2 and a.status = 'pending' and a.expires_at <= now() + interval '5 seconds'", [orderId, user.id]);
    if (seen) await checkPayment(seen.id).catch((e) => problem(seen.id, e)); // the old page has closed: how did it end?

    const step = await root.tx(async (db) => {
      const o = await mine(db);
      if (!o) return { response: notFound('Order not found.') };
      if (!isPrepaid(o.payment.method)) return { response: fail(409, 'NOT_ONLINE_PAYMENT', 'This order is not paid online.') };
      if (o.status !== 'pending_payment') return { response: fail(409, 'PAYMENT_CLOSED', 'This payment is already finished.') };
      const tries = await db.q("select id, status, checkout_url, expires_at, created_at > now() - interval '20 seconds' as fresh from app.payment_attempts where order_id = $1 order by created_at", [o.id]);
      const open = tries.find((a) => a.status === 'pending');
      if (open && new Date(open.expires_at).getTime() > Date.now() + 5000) return { open: o };
      if (open || tries.some((a) => a.status === 'creating' && a.fresh)) return { response: fail(409, 'PAYMENT_CHECKING', 'We are still checking your last payment. Please wait a moment.') };
      if (tries.length >= MAX_ATTEMPTS) return { response: fail(409, 'PAYMENT_TOO_MANY_TRIES', 'Too many tries. Cancel this payment and order again.') };
      const id = newId('pay');
      const amount = Math.round(o.total * 100);
      await db.q('insert into app.payment_attempts (id, order_id, amount) values ($1, $2, $3)', [id, o.id, amount]);
      return { id, amount, method: o.payment.method };
    });
    if (step.response) return step.response;
    if (step.open) return view(step.open);

    let page;
    try {
      const returnUrl = `${gateway.website}/payment-return.html?from=${c.body.returnTo === 'app' ? 'app' : 'web'}&order=${encodeURIComponent(orderId)}`;
      page = await gateway.create({ id: step.id, amount: step.amount, method: step.method, expiresIn: PAGE_SECONDS, returnUrl });
    } catch (error) {
      problem(step.id, error);
      await root.q("update app.payment_attempts set status = 'failed', error = 'The payment page could not be opened.' where id = $1", [step.id]);
      return fail(502, 'PAYMENT_GATEWAY_FAILED', 'The payment page could not be opened. Please try again.');
    }
    return view(
      await root.tx(async (db) => {
        const o = await mine(db);
        const until = new Date(Date.now() + PAGE_SECONDS * 1000).toISOString();
        const stillOpen = o.status === 'pending_payment'; // cancelled meanwhile: nobody gets to see the page
        await db.q('update app.payment_attempts set status = $2, checkout_url = $3, gateway_order_id = $4, expires_at = $5, checked_at = now() where id = $1', [step.id, stillOpen ? 'pending' : 'failed', page.url, page.gatewayOrderId, until]);
        if (!stillOpen) return o;
        await db.q('update app.orders set payment_expires_at = $2::timestamptz + make_interval(secs => $3) where id = $1', [o.id, until, GRACE_SECONDS]);
        return setPayment(db, o, { ...o.payment, status: 'pending', expiresAt: until });
      })
    );
  }

  /** Before a payment is shown or cancelled: has it been paid meanwhile? */
  async function refresh(c, orderId, seconds) {
    const user = await requireUser(c);
    const a = await root.one("select a.id from app.payment_attempts a join app.orders o on o.id = a.order_id where o.id = $1 and o.user_id = $2 and a.status = 'pending'", [orderId, user.id]);
    if (a) await checkPayment(a.id, seconds).catch((e) => problem(a.id, e));
  }

  /** An admin sends back everything this order still owes its customer. */
  async function refund(c, orderId) {
    const admin = await requireRole(c, 'admin', 'Admins only.');
    const step = await root.tx(async (db) => {
      const o = await loadOrder(db, 'o.id = $1', [orderId], { lock: true });
      if (!o) return { response: notFound('Order not found.') };
      const owed = await db.q("select id, order_id, amount, refund_status from app.payment_attempts where order_id = $1 and refund_status in ('requested', 'processing', 'failed') for update", [o.id]);
      const send = owed.filter((a) => a.refund_status !== 'processing');
      if (!send.length) return { response: owed.length ? fail(409, 'REFUND_IN_PROGRESS', 'This refund is already on its way.') : fail(409, 'NOTHING_TO_REFUND', 'There is nothing to refund for this order.') };
      for (const a of send) {
        a.refund_id = newId('rfd'); // the last one was declined, so this is a new refund
        await db.q("update app.payment_attempts set refund_status = 'processing', refund_id = $2, refund_error = null, refund_checked_at = now() where id = $1", [a.id, a.refund_id]);
      }
      await audit(db, admin.id, 'order_refund', 'order', o.id, { amount: send.reduce((n, a) => n + Number(a.amount), 0) / 100, refunds: send.map((a) => a.refund_id) });
      return { send };
    });
    if (step.response) return step.response;
    for (const a of step.send) {
      try {
        await settleRefund(a, await gateway.refund({ id: a.refund_id, paymentId: a.id, amount: Number(a.amount) }));
      } catch (error) {
        problem(a.refund_id, error);
        if (error.refused) await settleRefund(a, { state: 'FAILED', error: error.message });
        // No answer: it may have arrived. It stays `processing` and is looked up, never sent again.
      }
    }
    await signalChange(root, live, config, `/admin/orders/${orderId}/refund`, log);
    return null; // app.js answers with the order as it is now
  }

  /** The response, or null to carry on with the ordinary handlers. `next` is the request to answer instead. */
  async function handle(c) {
    const { method, path } = c;
    if (method === 'POST' && path === '/payments/phonepe/webhook') return webhook(c);
    const pay = /^\/orders\/([^/]+)\/payment(?:\/(start|cancel))?$/.exec(path);
    if (pay) {
      const id = decodeURIComponent(pay[1]);
      if (method === 'POST' && pay[2] === 'start') return start(c, id);
      if (method === 'GET' && !pay[2]) await refresh(c, id, 3);
      if (method === 'POST' && pay[2] === 'cancel') await refresh(c, id, 0);
      return null;
    }
    const back = /^\/admin\/orders\/([^/]+)\/refund$/.exec(path);
    if (method === 'POST' && back) return (await refund(c, decodeURIComponent(back[1]))) || { next: { method: 'GET', path: `/admin/orders/${back[1]}` } };
    return null;
  }

  return { handle, sweep, due };
}

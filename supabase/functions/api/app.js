// The whole API as one function: request in, { status, body } out. `index.ts` runs it on Supabase Edge
// Functions; `supabase/dev/server.mjs` runs it on this machine; the tests call it directly.
import { Abort, fail, newId } from './lib.js';
import { handleAdmin } from './admin.js';
import { handleApplications } from './applications.js';
import { handleAuth } from './auth.js';
import { handleCatalog } from './catalog.js';
import { handleCustomer } from './customer.js';
import { handleDelivery } from './delivery.js';
import { signalAll, signalChange } from './live.js';
import { handleNotifications, pushAll } from './notifications.js';
import { expirePayments, handleOrders } from './orders.js';
import { createPayments } from './payments.js';
import { handleProfile } from './profile.js';
import { handleShop } from './shop.js';
import { handleSupport } from './support.js';

const HANDLERS = [handleAuth, handleProfile, handleCatalog, handleCustomer, handleOrders, handleApplications, handleShop, handleDelivery, handleAdmin, handleNotifications, handleSupport];
const MAX_BODY = 7 * 1024 * 1024; // a 5 MB photo as base64 (about 6.7 MB), plus the JSON around it

/**
 * db: { q(text, values) → rows, tx(fn) }    storage: { put(path, bytes, type) → url, remove(url) }
 * config: { otpKey, checkCodes? }           log: (text) → void
 * live: { url, key, publish(topics) }, optional: Supabase Realtime (live.js)
 * push: async (messages) → void, optional: sends Expo push messages
 * payments: the payment gateway (phonepe.js), optional: without it UPI and card can't be chosen
 * later: (work: () => Promise) → void, runs work after the response (serverless hosts stop right after it)
 * sms: async (phone, code, minutes) → void, optional: sends a login code (whatsapp.js or msg91.js; its `channel` says which); throws when it was not accepted
 */
export function createApp({ db, storage, config, live = /** @type {{ url: string, key: string, publish: (topics: string[]) => Promise<void> } | null} */ (null), push = /** @type {((messages: any[]) => Promise<void>) | null} */ (null), payments: gateway = /** @type {any} */ (null), later = /** @type {(work: () => Promise<void>) => void} */ ((work) => void work()), sms = /** @type {((phone: string, code: string, minutes: number) => Promise<void>) | null} */ (null), log = /** @type {(text: string) => void} */ (() => {}) }) {
  const wrap = (d) => ({ q: (text, values = []) => d.q(text, values.map((v) => (v === undefined ? null : v))), one: async (text, values = []) => (await d.q(text, values.map((v) => (v === undefined ? null : v))))[0] ?? null });
  const root = {
    ...wrap(db),
    async tx(fn) {
      const outbox = [];
      const touched = new Set(); // ids of the users this change concerns
      const result = await db.tx((t) => fn({ ...wrap(t), outbox, touched }));
      await signalAll(live, config, touched, log);
      await pushAll(root, push, outbox, log);
      return result;
    },
  };

  const payments = gateway ? createPayments({ root, gateway, config, live, log }) : null;
  const checkPayments = async () => {
    await payments?.sweep().catch((error) => log(`Payment check failed: ${error?.message || error}`));
  };

  async function route(c) {
    for (const handle of HANDLERS) {
      const response = await handle(c);
      if (response) return response;
    }
    return fail(404, 'NOT_FOUND', 'There is nothing at this address.');
  }

  /** `path` is the part after /api/v1; header names must be lower case. */
  async function handle({ method, path, query = {}, headers = {}, rawBody = '' }) {
    try {
      if (rawBody.length > MAX_BODY) return fail(413, 'FILE_TOO_LARGE', 'This request is too large.');
      let body = {};
      try {
        body = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        return fail(400, 'INVALID_JSON', 'The request body is not valid JSON.');
      }
      if (body === null || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'INVALID_JSON', 'The request body must be a JSON object.');
      if (/^\/(cart|checkout|orders|shopkeeper|admin\/products)/.test(path)) await expirePayments(root);
      const c = { method, path, query, headers, body, storage, config, live, sms, log, gateway, db: root };
      if (payments) {
        if (payments.due()) later(checkPayments);
        const response = await payments.handle(c);
        if (response?.next) return await route({ ...c, ...response.next });
        if (response) return response;
      }
      // Every change is one transaction. A returned error keeps what was written (wrong-code counters); a thrown one rolls back.
      if (method === 'GET') return await route(c);
      const response = await root.tx((t) => route({ ...c, db: t }));
      if (response.status < 300) await signalChange(root, live, config, path, log);
      return response;
    } catch (error) {
      if (error instanceof Abort) return error.response;
      if (error instanceof URIError) return fail(400, 'VALIDATION_ERROR', 'The address is not valid.');
      if (error?.code === '23505') return fail(409, 'CONFLICT', 'Someone else just made the same change. Please try again.');
      const requestId = newId('err');
      log(`[${requestId}] ${method} ${path}: ${error?.stack || error}`);
      return fail(500, 'SERVER_ERROR', 'Something went wrong. Please try again.', { details: { requestId } });
    }
  }
  return Object.assign(handle, { checkPayments });
}

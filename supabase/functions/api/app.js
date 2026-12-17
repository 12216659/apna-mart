// The whole API as one function: request in, { status, body } out. `index.ts` runs it on Supabase Edge
// Functions; `supabase/dev/server.mjs` runs it on this machine; the tests call it directly.
import { Abort, fail, newId } from './lib.js';
import { handleAdmin } from './admin.js';
import { handleApplications } from './applications.js';
import { handleAuth } from './auth.js';
import { handleCatalog } from './catalog.js';
import { handleCustomer } from './customer.js';
import { handleDelivery } from './delivery.js';
import { handleNotifications } from './notifications.js';
import { expirePayments, handleOrders } from './orders.js';
import { handleShop } from './shop.js';

const HANDLERS = [handleAuth, handleCatalog, handleCustomer, handleOrders, handleApplications, handleShop, handleDelivery, handleAdmin, handleNotifications];
const MAX_BODY = 1.6 * 1024 * 1024; // a 1 MB photo as base64, plus the JSON around it

/**
 * db: { q(text, values) → rows, tx(fn) }    storage: { put(path, bytes, type) → url }
 * config: { otpKey }                        log: (text) → void
 */
export function createApp({ db, storage, config, log = /** @type {(text: string) => void} */ (() => {}) }) {
  const wrap = (d) => ({ q: (text, values = []) => d.q(text, values.map((v) => (v === undefined ? null : v))), one: async (text, values = []) => (await d.q(text, values.map((v) => (v === undefined ? null : v))))[0] ?? null });
  const root = { ...wrap(db), tx: (fn) => db.tx((t) => fn(wrap(t))) };

  async function route(c) {
    for (const handle of HANDLERS) {
      const response = await handle(c);
      if (response) return response;
    }
    return fail(404, 'NOT_FOUND', 'There is nothing at this address.');
  }

  /** `path` is the part after /api/v1; header names must be lower case. */
  return async function handle({ method, path, query = {}, headers = {}, rawBody = '' }) {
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
      const c = { method, path, query, headers, body, storage, config, log, db: root };
      // Every change is one transaction. A returned error keeps what was written (wrong-code counters); a thrown one rolls back.
      return method === 'GET' ? await route(c) : await root.tx((t) => route({ ...c, db: t }));
    } catch (error) {
      if (error instanceof Abort) return error.response;
      if (error instanceof URIError) return fail(400, 'VALIDATION_ERROR', 'The address is not valid.');
      if (error?.code === '23505') return fail(409, 'CONFLICT', 'Someone else just made the same change. Please try again.');
      const requestId = newId('err');
      log(`[${requestId}] ${method} ${path}: ${error?.stack || error}`);
      return fail(500, 'SERVER_ERROR', 'Something went wrong. Please try again.', { details: { requestId } });
    }
  };
}

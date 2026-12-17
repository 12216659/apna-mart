// DEV-ONLY fetch replacement that answers API calls locally (docs/API_CONTRACT_DRAFT.md).
// apiClient loads this file only when env.useDevMocks is true, which requires __DEV__ and
// APP_ENV=development – so it is never active in staging/production builds.
// Unknown endpoints return 501 NOT_MOCKED instead of inventing data.
import { handleAccount } from './mockAccount';
import { handleAuth } from './mockAuth';
import { handleLocation } from './mockLocation';
import { handleCatalog } from './mockCatalog';
import { handleFavourites } from './mockFavourites';
import { handleOrders } from './mockOrders';
import { handleShop } from './mockShop';
import { handleDelivery } from './mockDelivery';
import { handleAdmin } from './mockAdmin';
import { handleNotifications } from './mockNotify';
import { expirePayments } from './mockPayments';

const LATENCY_MS = 350;
const handlers = [handleAuth, handleAccount, handleLocation, handleCatalog, handleFavourites, handleOrders, handleShop, handleDelivery, handleAdmin, handleNotifications];

function respond(status, body) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
}

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError');
}

async function process(url, init) {
  const parsed = new URL(url);
  const path = parsed.pathname.replace(/^.*?\/api\/v1/, '');
  const query = Object.fromEntries(parsed.searchParams.entries());
  let body = {};
  try {
    body = init.body ? JSON.parse(init.body) : {};
  } catch {
    body = {};
  }

  await expirePayments();
  for (const handle of handlers) {
    const res = await handle(init.method || 'GET', path, { body, query, headers: init.headers || {} });
    if (res) return respond(res.status, res.body);
  }
  return respond(501, { error: { code: 'NOT_MOCKED', message: `Dev mock has no handler for ${init.method || 'GET'} ${path}` } });
}

// Mirrors real fetch: an aborted signal rejects immediately instead of leaving the latency timer
// (and this request's share of work) running in the background after the caller stopped caring.
export default function mockFetch(url, init = {}) {
  const { signal } = init;
  if (signal?.aborted) return Promise.reject(abortError());

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      process(url, init).then(resolve, reject);
    }, LATENCY_MS);
    signal?.addEventListener?.('abort', onAbort);
  });
}

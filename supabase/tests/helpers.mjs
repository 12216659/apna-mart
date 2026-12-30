// Shared by the API tests: a fresh backend plus a small client that behaves like the app.
import assert from 'node:assert/strict';
import { DEV_PASSWORD, createBackend } from '../dev/backend.mjs';

export const HOME = { lat: 17.4375, lng: 78.4483 }; // Ameerpet: stores 1, 2 and 3 serve it
export const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
export const ADDRESS = { type: 'home', house: 'Flat 2', street: 'Main Road', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', latitude: 17.437, longitude: 78.449 };

export async function start(options) {
  const logs = [];
  const backend = await createBackend({ log: (t) => logs.push(t), checkCodes: true, ...options });
  async function call(method, path, { token, body, query = {}, headers = {} } = {}) {
    const res = await backend.handle({ method, path, query, rawBody: body === undefined ? '' : JSON.stringify(body), headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });
    return { status: res.status, data: res.body.data, error: res.body.error, meta: res.body.meta };
  }
  const login = async (identifier, password = DEV_PASSWORD) => {
    const r = await call('POST', '/auth/login', { body: { identifier, password } });
    assert.equal(r.status, 200, JSON.stringify(r.error));
    return r.data.accessToken;
  };
  /** Last code "sent by SMS" (from the development log). */
  const lastCode = (kind = '') => {
    const line = logs.filter((l) => l.includes(kind)).at(-1) || '';
    return /code[^:]*: (\d+)/.exec(line)?.[1];
  };
  return { ...backend, call, login, logs, lastCode };
}

let keys = 0;
/** Fills the customer's cart for a store and places an order. Cash on delivery unless told otherwise. */
export async function placeOrder(api, token, { storeId = '2', productId = 'p_ghee', quantity = 1, fulfilment = 'delivery', paymentMethod = fulfilment === 'pickup' ? 'upi' : 'cod' } = {}) {
  await api.call('DELETE', '/cart', { token });
  const added = await api.call('POST', '/cart/items', { token, body: { storeId, productId, quantity, fulfilment } });
  assert.equal(added.status, 200, JSON.stringify(added.error));
  let addressId = null;
  if (fulfilment === 'delivery') {
    const list = (await api.call('GET', '/addresses', { token })).data;
    addressId = list[0]?.id ?? (await api.call('POST', '/addresses', { token, body: ADDRESS })).data.id;
  }
  const preview = (await api.call('POST', '/checkout/preview', { token, body: { storeId, fulfilment, addressId } })).data;
  return api.call('POST', '/orders', {
    token,
    headers: { 'idempotency-key': `k${(keys += 1)}` },
    body: { storeId, fulfilment, addressId, paymentMethod, expectedTotal: preview.total, pickupSlot: preview.pickup?.slots[0]?.startsAt },
  });
}
export const shopAction = (api, token, orderId, action, reason) => api.call('POST', `/shopkeeper/orders/${orderId}/actions`, { token, body: { action, reason } });
/** Takes a placed delivery order to "ready". */
export async function makeReady(api, shopToken, orderId) {
  for (const action of ['accept', 'start_preparing', 'mark_ready']) assert.equal((await shopAction(api, shopToken, orderId, action)).status, 200);
}
export async function goOnline(api, riderToken) {
  assert.equal((await api.call('PATCH', '/delivery/status', { token: riderToken, body: { online: true } })).status, 200);
  assert.equal((await api.call('POST', '/delivery/location', { token: riderToken, body: { latitude: 17.4365, longitude: 78.45 } })).status, 200);
}

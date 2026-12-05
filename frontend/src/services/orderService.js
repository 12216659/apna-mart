// /checkout and /orders – docs/API_CONTRACT_DRAFT.md (F6). Totals always come from the backend.
import * as Crypto from 'expo-crypto';

import api from './apiClient';

const unwrap = (res) => res?.data ?? res;

/** New Idempotency-Key for one checkout attempt (reused for every retry of that attempt). */
export function newIdempotencyKey() {
  try {
    if (typeof Crypto.randomUUID === 'function') return Crypto.randomUUID();
  } catch {
    // fall through
  }
  return `ik_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

// `location` = the customer's selected shopping point; the backend re-checks that the cart's store
// still serves it (store ranges can change after items were added).
const point = (location) => (location && Number.isFinite(location.latitude) ? { latitude: location.latitude, longitude: location.longitude } : {});

export const getCheckoutPreview = async ({ fulfilment, addressId, location } = {}, { signal } = {}) =>
  unwrap(await api.post('/checkout/preview', { fulfilment, addressId, ...point(location) }, { signal }));

export const getPaymentMethods = async ({ signal } = {}) => unwrap(await api.get('/checkout/payment-methods', { signal }));

/** POST /orders. `idempotencyKey` is required; resending the same key + body returns the same order. */
export async function placeOrder({ fulfilment, addressId, paymentMethod, instructions, expectedTotal, location }, idempotencyKey) {
  if (!idempotencyKey) throw new Error('placeOrder needs an idempotency key');
  return unwrap(
    await api.post('/orders', { fulfilment, addressId: addressId || undefined, paymentMethod, instructions: instructions || undefined, expectedTotal, ...point(location) }, { idempotencyKey })
  );
}

export const getOrders = async ({ status, page = 1, pageSize = 20, signal } = {}) =>
  unwrap(await api.get('/orders', { query: { status: status || undefined, page, pageSize }, signal }));

export const getOrder = async (id, { signal } = {}) => unwrap(await api.get(`/orders/${encodeURIComponent(id)}`, { signal }));

// ---- F9: tracking, delivery code, cancel ----
export const getTracking = async (id, { signal } = {}) => unwrap(await api.get(`/orders/${encodeURIComponent(id)}/tracking`, { signal }));
export const getDeliveryOtp = async (id, { signal } = {}) => unwrap(await api.get(`/orders/${encodeURIComponent(id)}/delivery-otp`, { signal }));
export const regenerateDeliveryOtp = async (id) => unwrap(await api.post(`/orders/${encodeURIComponent(id)}/delivery-otp/regenerate`, {}));
// Store pickup OTP (customer only): shown at the counter, verified by the shopkeeper.
export const getPickupOtp = async (id, { signal } = {}) => unwrap(await api.get(`/orders/${encodeURIComponent(id)}/pickup-otp`, { signal }));
export const regeneratePickupOtp = async (id) => unwrap(await api.post(`/orders/${encodeURIComponent(id)}/pickup-otp/regenerate`, {}));
export const cancelOrder = async (id, reason) => unwrap(await api.post(`/orders/${encodeURIComponent(id)}/cancel`, { reason }));

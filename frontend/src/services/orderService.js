// /checkout and /orders – docs/API_CONTRACT_DRAFT.md (F6). Totals always come from the backend.
import { Platform } from 'react-native';

import * as Crypto from 'expo-crypto';

import api from './apiClient';
import env from '../config/env';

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

export const getCheckoutPreview = async ({ storeId, fulfilment, addressId, location } = {}, { signal } = {}) =>
  unwrap(await api.post('/checkout/preview', { storeId, fulfilment, addressId, ...point(location) }, { signal }));

export const getPaymentMethods = async ({ fulfilment, signal } = {}) => unwrap(await api.get('/checkout/payment-methods', { query: { fulfilment }, signal }));

/** POST /orders. `idempotencyKey` is required; resending the same key + body returns the same order. */
export async function placeOrder({ storeId, fulfilment, addressId, pickupSlot, paymentMethod, instructions, expectedTotal, location }, idempotencyKey) {
  if (!idempotencyKey) throw new Error('placeOrder needs an idempotency key');
  return unwrap(
    await api.post('/orders', { storeId, fulfilment, addressId: addressId || undefined, pickupSlot: pickupSlot || undefined, paymentMethod, instructions: instructions || undefined, expectedTotal, ...point(location) }, { idempotencyKey })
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
// Pickup: where the customer is now → { travel, arrived, shopNotifiedAt }. The backend tells the shop once.
export const reportPickupPosition = async (id, { latitude, longitude }) => unwrap(await api.post(`/orders/${encodeURIComponent(id)}/arrival`, { latitude, longitude }));
/** 1–5 stars for the store of a finished order → the updated order. */
export const rateOrder = async (id, rating) => unwrap(await api.post(`/orders/${encodeURIComponent(id)}/review`, { rating }));
/** Puts a past order's items back into that store's cart → { storeId, added, unavailable, cart }. */
export const reorder = async (id) => unwrap(await api.post(`/orders/${encodeURIComponent(id)}/reorder`, {}));

// ---- Online payment of a `pending_payment` order. The app only reads the status; it can't set it. ----
const payment = (id) => `/orders/${encodeURIComponent(id)}/payment`;
export const getPayment = async (id, { signal } = {}) => unwrap(await api.get(payment(id), { signal }));
/** Opens (or finds again) the gateway's payment page: the answer's `checkoutUrl`. */
export const startPayment = async (id) => unwrap(await api.post(`${payment(id)}/start`, { returnTo: Platform.OS === 'web' ? 'web' : 'app' }, { timeout: 30_000 }));
export const cancelPayment = async (id) => unwrap(await api.post(`${payment(id)}/cancel`, {}));
export const retryPayment = async (id) => unwrap(await api.post(`${payment(id)}/retry`, {}));
/** DEV MOCK ONLY: stands in for the gateway's result ('success' | 'failure'). No money moves. */
export async function sendTestPaymentResult(id, result) {
  if (!env.useDevMocks) throw new Error('Test payments only exist in the dev mock');
  return unwrap(await api.post(`${payment(id)}/test-result`, { result }));
}

export const cancelOrder = async (id, reason) => unwrap(await api.post(`/orders/${encodeURIComponent(id)}/cancel`, { reason }));

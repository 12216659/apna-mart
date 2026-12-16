// Shared test helpers (used only by __tests__): pickup orders are prepaid, so placing one always means
// choosing a slot and getting the (mock) payment verified.
import * as orders from '../services/orderService';

/** Request for a pickup order from a pickup preview, with the first offered time. */
export const pickupRequest = (storeId, preview, extra = {}) => ({
  storeId,
  fulfilment: 'pickup',
  pickupSlot: preview.pickup.slots[0].startsAt,
  paymentMethod: 'upi',
  expectedTotal: preview.total,
  ...extra,
});

/** Orders the store's pickup cart and pays for it. Returns the placed order, as the shop gets it. */
export async function orderPickup(storeId, { key = `k-${Math.random()}`, location } = {}) {
  const preview = await orders.getCheckoutPreview({ storeId, fulfilment: 'pickup', location });
  const order = await orders.placeOrder(pickupRequest(storeId, preview, { location }), key);
  await orders.sendTestPaymentResult(order.id, 'success');
  return orders.getOrder(order.id);
}

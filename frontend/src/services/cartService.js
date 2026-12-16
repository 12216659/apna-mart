// /cart – docs/API_CONTRACT_DRAFT.md (§ Cart). One cart per store; every call returns all of them:
// { shops: [cart], shopCount, itemCount, subtotal }. Totals come from the backend.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;
const at = (loc) => ({ lat: loc?.latitude, lng: loc?.longitude });

export const getCart = async ({ signal } = {}) => unwrap(await api.get('/cart', { signal }));

export const addItem = async ({ storeId, productId, quantity = 1, fulfilment }, loc) =>
  unwrap(await api.post('/cart/items', { storeId, productId, quantity, fulfilment }, { query: at(loc) }));

const shop = (storeId) => `/cart/stores/${encodeURIComponent(storeId)}`;

export const setItemQuantity = async (storeId, productId, quantity) =>
  unwrap(await api.patch(`${shop(storeId)}/items/${encodeURIComponent(productId)}`, { quantity }));

export const setFulfilment = async (storeId, fulfilment) => unwrap(await api.patch(shop(storeId), { fulfilment }));

/** Empties one store's cart; the others are untouched. */
export const clearStoreCart = async (storeId) => unwrap(await api.delete(shop(storeId)));

export const clearCart = async () => unwrap(await api.delete('/cart'));

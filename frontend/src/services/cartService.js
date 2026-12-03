// /cart – docs/API_CONTRACT_DRAFT.md (F4). One cart = one store; totals come from the backend.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;
const at = (loc) => ({ lat: loc?.latitude, lng: loc?.longitude });

export const getCart = async ({ signal } = {}) => unwrap(await api.get('/cart', { signal }));

export const addItem = async ({ storeId, productId, quantity = 1, replaceCart = false, fulfilment }, loc) =>
  unwrap(await api.post('/cart/items', { storeId, productId, quantity, replaceCart: replaceCart || undefined, fulfilment }, { query: at(loc) }));

export const setItemQuantity = async (productId, quantity) =>
  unwrap(await api.patch(`/cart/items/${encodeURIComponent(productId)}`, { quantity }));

export const setFulfilment = async (fulfilment) => unwrap(await api.patch('/cart', { fulfilment }));

export const clearCart = async () => unwrap(await api.delete('/cart'));

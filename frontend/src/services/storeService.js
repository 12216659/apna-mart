// /stores – docs/API_CONTRACT_DRAFT.md (F4). The backend applies each store's service range using lat/lng.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;
const at = (loc) => ({ lat: loc?.latitude, lng: loc?.longitude });

export const getNearbyStores = async (loc, filters = {}, { page = 1, pageSize = 20, signal } = {}) =>
  unwrap(await api.get('/stores/nearby', { query: { ...at(loc), ...filters, page, pageSize }, signal }));

export const getStore = async (id, loc, { signal } = {}) =>
  unwrap(await api.get(`/stores/${encodeURIComponent(id)}`, { query: at(loc), signal }));

export const getStoreProduct = async (storeId, productId, loc, { signal } = {}) =>
  unwrap(await api.get(`/stores/${encodeURIComponent(storeId)}/products/${encodeURIComponent(productId)}`, { query: at(loc), signal }));

export const getStoreProducts = async (id, loc, filters = {}, { page = 1, pageSize = 20, signal } = {}) =>
  unwrap(await api.get(`/stores/${encodeURIComponent(id)}/products`, { query: { ...at(loc), ...filters, page, pageSize }, signal }));

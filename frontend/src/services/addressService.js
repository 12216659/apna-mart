// /addresses and /locations – shapes per docs/API_CONTRACT_DRAFT.md.
// Serviceability (any store whose service range covers the point) is decided by the backend; the app only displays it.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;

export const listAddresses = async ({ signal } = {}) => unwrap(await api.get('/addresses', { signal }));
export const createAddress = async (address) => unwrap(await api.post('/addresses', address));
export const updateAddress = async (id, address) => unwrap(await api.patch(`/addresses/${encodeURIComponent(id)}`, address));
export const deleteAddress = async (id) => unwrap(await api.delete(`/addresses/${encodeURIComponent(id)}`));
export const setDefaultAddress = async (id) => unwrap(await api.post(`/addresses/${encodeURIComponent(id)}/default`));

/** { serviceable, storeCount, radiusMetres, message } for a coordinate. */
export const checkServiceability = async ({ latitude, longitude }, { signal } = {}) =>
  unwrap(await api.post('/locations/serviceability', { latitude, longitude }, { signal }));

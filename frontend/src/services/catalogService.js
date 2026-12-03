// /home and /categories – docs/API_CONTRACT_DRAFT.md (F4). Every call carries the selected point.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;
const at = (loc) => ({ lat: loc?.latitude, lng: loc?.longitude });

export const getHome = async (loc, { signal } = {}) => unwrap(await api.get('/home', { query: at(loc), signal }));
export const getCategories = async ({ signal } = {}) => unwrap(await api.get('/categories', { signal }));

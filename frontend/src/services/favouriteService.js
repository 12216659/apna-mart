// /favourites – docs/API_CONTRACT_DRAFT.md (F5). Product favourites use the store product id.
import api from './apiClient';

const unwrap = (res) => res?.data ?? res;
const path = (kind, id) => `/favourites/${kind}/${encodeURIComponent(id)}`;

export const getFavourites = async (loc, { signal } = {}) =>
  unwrap(await api.get('/favourites', { query: { lat: loc?.latitude, lng: loc?.longitude }, signal }));

export const addFavourite = async (kind, id) => unwrap(await api.post(path(kind, id), {}));

export const removeFavourite = async (kind, id) => unwrap(await api.delete(path(kind, id)));

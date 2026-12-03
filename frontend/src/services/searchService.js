// /search – docs/API_CONTRACT_DRAFT.md (F4).
import api from './apiClient';
import * as storage from './storageService';
import { STORAGE_KEYS } from '../config/constants';

const unwrap = (res) => res?.data ?? res;
const MAX_RECENT = 8;

export const search = async ({ q, type, inStock, sort }, loc, { page = 1, pageSize = 20, signal } = {}) =>
  unwrap(await api.get('/search', { query: { q, type, inStock: inStock || undefined, sort, lat: loc?.latitude, lng: loc?.longitude, page, pageSize }, signal }));

export const getPopularSearches = async (loc, { signal } = {}) =>
  unwrap(await api.get('/search/popular', { query: { lat: loc?.latitude, lng: loc?.longitude }, signal }));

// Recent searches are a per-device convenience (not sensitive) – AsyncStorage.
export const getRecentSearches = () => storage.getJSON(STORAGE_KEYS.RECENT_SEARCHES, []);

export async function addRecentSearch(term) {
  const t = term.trim();
  if (t.length < 2) return getRecentSearches();
  const list = [t, ...(await getRecentSearches()).filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, MAX_RECENT);
  await storage.setJSON(STORAGE_KEYS.RECENT_SEARCHES, list);
  return list;
}

export async function clearRecentSearches() {
  await storage.setJSON(STORAGE_KEYS.RECENT_SEARCHES, []);
  return [];
}

// Screen-facing data hooks for F4 (home, categories, stores, products, search).
// All keyed by the selected location so changing location refetches everything.
import { useCallback, useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { useLocation } from '../context/LocationContext';
import * as catalogService from '../services/catalogService';
import * as storeService from '../services/storeService';
import * as searchService from '../services/searchService';
import useRefreshOnFocus from './useRefreshOnFocus';
import { PAGE_SIZE } from '../config/constants';

export const locKey = (loc) => (loc ? [Math.round(loc.latitude * 1e5), Math.round(loc.longitude * 1e5)] : null);

const pages = {
  initialPageParam: 1,
  getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined),
};

export const flattenPages = (data) => data?.pages?.flatMap((p) => p.items) ?? [];

export function useHome() {
  const { selected } = useLocation();
  return useRefreshOnFocus(
    useQuery({
      queryKey: ['home', locKey(selected)],
      queryFn: ({ signal }) => catalogService.getHome(selected, { signal }),
      enabled: Boolean(selected),
    }),
  );
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: ({ signal }) => catalogService.getCategories({ signal }), staleTime: 10 * 60 * 1000 });
}

export function useNearbyStores(filters) {
  const { selected } = useLocation();
  return useRefreshOnFocus(
    useInfiniteQuery({
      queryKey: ['stores', locKey(selected), filters],
      queryFn: ({ pageParam, signal }) => storeService.getNearbyStores(selected, filters, { page: pageParam, pageSize: PAGE_SIZE, signal }),
      enabled: Boolean(selected),
      ...pages,
    }),
  );
}

/** Stores that can serve a point which isn't the chosen location yet (map on "Confirm your location"). */
export function useStoresAround(point) {
  return useQuery({
    queryKey: ['storesAround', locKey(point)],
    queryFn: ({ signal }) => storeService.getNearbyStores(point, {}, { page: 1, pageSize: PAGE_SIZE, signal }),
    enabled: Boolean(point),
    staleTime: 60 * 1000,
    placeholderData: (previous) => previous, // keep the pins while the map is being moved
  });
}

export function useStore(storeId) {
  const { selected } = useLocation();
  return useQuery({
    queryKey: ['store', storeId, locKey(selected)],
    queryFn: ({ signal }) => storeService.getStore(storeId, selected, { signal }),
    enabled: Boolean(storeId && selected),
  });
}

export function useStoreProduct(storeId, productId) {
  const { selected } = useLocation();
  return useQuery({
    queryKey: ['storeProduct', storeId, productId, locKey(selected)],
    queryFn: ({ signal }) => storeService.getStoreProduct(storeId, productId, selected, { signal }),
    enabled: Boolean(storeId && productId && selected),
  });
}

export function useStoreProducts(storeId, filters) {
  const { selected } = useLocation();
  return useInfiniteQuery({
    queryKey: ['storeProducts', storeId, locKey(selected), filters],
    queryFn: ({ pageParam, signal }) => storeService.getStoreProducts(storeId, selected, filters, { page: pageParam, pageSize: PAGE_SIZE, signal }),
    enabled: Boolean(storeId && selected),
    ...pages,
  });
}

export function useSearch(params) {
  const { selected } = useLocation();
  const q = params.q.trim();
  return useInfiniteQuery({
    queryKey: ['search', locKey(selected), { ...params, q }],
    queryFn: ({ pageParam, signal }) => searchService.search({ ...params, q }, selected, { page: pageParam, pageSize: PAGE_SIZE, signal }),
    enabled: Boolean(selected) && q.length >= 2,
    ...pages,
  });
}

export function usePopularSearches() {
  const { selected } = useLocation();
  return useQuery({
    queryKey: ['popularSearches', locKey(selected)],
    queryFn: ({ signal }) => searchService.getPopularSearches(selected, { signal }),
    enabled: Boolean(selected),
    staleTime: 10 * 60 * 1000,
  });
}

export function useRecentSearches() {
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    let alive = true;
    searchService.getRecentSearches().then((r) => alive && setRecent(r || []));
    return () => {
      alive = false;
    };
  }, []);
  const add = useCallback(async (term) => setRecent(await searchService.addRecentSearch(term)), []);
  const clear = useCallback(async () => setRecent(await searchService.clearRecentSearches()), []);
  return { recent, add, clear };
}

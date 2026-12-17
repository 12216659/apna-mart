// F10 admin data hooks. Every decision refreshes everything it can affect (dashboard counts,
// lists, details), so the console never shows a stale queue.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import useRefreshOnFocus from './useRefreshOnFocus';
import * as admin from '../services/adminService';

const pages = { initialPageParam: 1, getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined) };

// People and orders change all the time: coming back to a page reloads anything older than this.
const FRESH_MS = 5_000;

function useKey() {
  const { user } = useAuth();
  return { key: ['admin', user?.id], enabled: user?.role === 'admin' };
}

/** Counts and the approvals queue. No polling: refreshed after every decision, on pull-to-refresh and when the page is opened again. */
export function useAdminDashboard() {
  const { key, enabled } = useKey();
  return useRefreshOnFocus(useQuery({ queryKey: [...key, 'dashboard'], queryFn: ({ signal }) => admin.getDashboard({ signal }), enabled, staleTime: FRESH_MS }));
}

/** Paged admin list. `kind`: applications | stores | shopkeepers | customers | partners | userOrders | products | rangeRequests. */
export function useAdminList(kind, filters = {}, { enabled: wanted = true } = {}) {
  const { key, enabled } = useKey();
  const fetchers = {
    applications: admin.getApplications,
    stores: admin.getStores,
    shopkeepers: admin.getShopkeepers,
    customers: admin.getCustomers,
    partners: admin.getPartners,
    userOrders: admin.getUserOrders,
    products: admin.getProducts,
    rangeRequests: admin.getRangeRequests,
  };
  return useRefreshOnFocus(
    useInfiniteQuery({
      queryKey: [...key, kind, filters],
      queryFn: ({ pageParam, signal }) => fetchers[kind]({ ...filters, page: pageParam, signal }),
      enabled: enabled && wanted,
      staleTime: FRESH_MS,
      ...pages,
    }),
  );
}

export function useAdminItem(kind, id) {
  const { key, enabled } = useKey();
  const fetchers = { store: admin.getStore, user: admin.getUser, order: admin.getOrder, application: admin.getApplication, product: admin.getProduct };
  return useRefreshOnFocus(useQuery({ queryKey: [...key, kind, id], queryFn: ({ signal }) => fetchers[kind](id, { signal }), enabled: enabled && Boolean(id), staleTime: FRESH_MS }));
}

export function useAdminCategories() {
  const { key, enabled } = useKey();
  return useRefreshOnFocus(useQuery({ queryKey: [...key, 'categories'], queryFn: ({ signal }) => admin.getCategories({ signal }), enabled, staleTime: FRESH_MS }));
}

export function useAdminBanners() {
  const { key, enabled } = useKey();
  return useRefreshOnFocus(useQuery({ queryKey: [...key, 'banners'], queryFn: ({ signal }) => admin.getBanners({ signal }), enabled, staleTime: FRESH_MS }));
}

export function useAdminSettings() {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'settings'], queryFn: ({ signal }) => admin.getSettings({ signal }), enabled }); // not reloaded on return: it would overwrite a half-filled form
}

export function useAdminReports(range) {
  const { key, enabled } = useKey();
  return useRefreshOnFocus(useQuery({ queryKey: [...key, 'reports', range], queryFn: ({ signal }) => admin.getReports({ ...range, signal }), enabled, staleTime: FRESH_MS }));
}

export function useAdminMutations() {
  const qc = useQueryClient();
  const { key } = useKey();
  // Something that no longer exists (a removed product whose page is still open) is not asked for again.
  const refreshAll = () => qc.invalidateQueries({ queryKey: key, predicate: (q) => q.state.error?.status !== 404 });
  // What customers see on this device (home banners, store products) must not stay stale either.
  const refreshCatalogue = () => Promise.all([refreshAll(), ...['home', 'stores', 'storeProducts', 'storeProduct', 'search'].map((k) => qc.invalidateQueries({ queryKey: [k] }))]);
  return {
    // Partner: approve(id). Store: approve({ id, username }) → { application, credentials } (credentials shown once).
    approve: useMutation({ mutationFn: (arg) => (typeof arg === 'string' ? admin.approveApplication(arg) : admin.approveApplication(arg.id, { username: arg.username })), onSettled: refreshAll }),
    startReview: useMutation({ mutationFn: admin.startReview, onSettled: refreshAll }),
    requestInfo: useMutation({ mutationFn: ({ id, message }) => admin.requestMoreInfo(id, message), onSettled: refreshAll }),
    resetAccess: useMutation({ mutationFn: admin.resetAccess, onSettled: refreshAll }),
    reject: useMutation({ mutationFn: ({ id, reason }) => admin.rejectApplication(id, reason), onSettled: refreshAll }),
    approveRange: useMutation({ mutationFn: admin.approveRangeRequest, onSettled: refreshAll }),
    rejectRange: useMutation({ mutationFn: ({ id, reason }) => admin.rejectRangeRequest(id, reason), onSettled: refreshAll }),
    setStoreActive: useMutation({ mutationFn: ({ id, active, reason }) => admin.setStoreActive(id, active, reason), onSettled: refreshAll }),
    setSuspended: useMutation({ mutationFn: ({ id, suspended, reason }) => admin.setSuspended(id, suspended, reason), onSettled: refreshCatalogue }),
    cancelOrder: useMutation({ mutationFn: ({ id, reason }) => admin.cancelOrder(id, reason), onSettled: refreshAll }),
    // Catalogue changes also affect what customers and shops see.
    createCategory: useMutation({ mutationFn: admin.createCategory, onSettled: () => Promise.all([refreshAll(), qc.invalidateQueries({ queryKey: ['categories'] })]) }),
    updateCategory: useMutation({
      mutationFn: ({ id, ...patch }) => admin.updateCategory(id, patch),
      onSuccess: (list) => qc.setQueryData([...key, 'categories'], list),
      onSettled: () => qc.invalidateQueries({ queryKey: ['categories'] }),
    }),
    moveCategory: useMutation({
      mutationFn: ({ id, direction }) => admin.moveCategory(id, direction),
      onSuccess: (list) => qc.setQueryData([...key, 'categories'], list),
      onSettled: () => qc.invalidateQueries({ queryKey: ['categories'] }),
    }),
    setProductBlocked: useMutation({ mutationFn: ({ productId, blocked, reason }) => admin.setProductBlocked(productId, blocked, reason), onSettled: refreshCatalogue }),
    updateProduct: useMutation({ mutationFn: ({ id, ...patch }) => admin.updateProduct(id, patch), onSettled: refreshCatalogue }),
    removeProduct: useMutation({ mutationFn: ({ id, reason }) => admin.removeProduct(id, reason), onSettled: refreshCatalogue }),
    saveBanner: useMutation({ mutationFn: admin.saveBanner, onSettled: refreshCatalogue }),
    deleteBanner: useMutation({ mutationFn: admin.deleteBanner, onSettled: refreshCatalogue }),
    moveBanner: useMutation({ mutationFn: ({ id, direction }) => admin.moveBanner(id, direction), onSuccess: (list) => qc.setQueryData([...key, 'banners'], list), onSettled: refreshCatalogue }),
    updateSettings: useMutation({ mutationFn: admin.updateSettings, onSuccess: (s) => qc.setQueryData([...key, 'settings'], s), onSettled: refreshAll }),
  };
}

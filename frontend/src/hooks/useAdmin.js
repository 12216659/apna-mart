// F10 admin data hooks. Every decision refreshes everything it can affect (dashboard counts,
// lists, details), so the console never shows a stale queue.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import * as admin from '../services/adminService';

const pages = { initialPageParam: 1, getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined) };

function useKey() {
  const { user } = useAuth();
  return { key: ['admin', user?.id], enabled: user?.role === 'admin' };
}

export function useAdminDashboard() {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'dashboard'], queryFn: ({ signal }) => admin.getDashboard({ signal }), enabled, refetchInterval: 30_000 });
}

/** Paged admin list. `kind`: applications | stores | customers | partners | orders | products | rangeRequests. */
export function useAdminList(kind, filters = {}) {
  const { key, enabled } = useKey();
  const fetchers = { applications: admin.getApplications, stores: admin.getStores, customers: admin.getCustomers, partners: admin.getPartners, orders: admin.getOrders, products: admin.getProducts, rangeRequests: admin.getRangeRequests };
  return useInfiniteQuery({
    queryKey: [...key, kind, filters],
    queryFn: ({ pageParam, signal }) => fetchers[kind]({ ...filters, page: pageParam, signal }),
    enabled,
    ...pages,
  });
}

export function useAdminItem(kind, id) {
  const { key, enabled } = useKey();
  const fetchers = { store: admin.getStore, user: admin.getUser, order: admin.getOrder, application: admin.getApplication };
  return useQuery({ queryKey: [...key, kind, id], queryFn: ({ signal }) => fetchers[kind](id, { signal }), enabled: enabled && Boolean(id) });
}

export function useAdminCategories() {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'categories'], queryFn: ({ signal }) => admin.getCategories({ signal }), enabled });
}

export function useAdminSettings() {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'settings'], queryFn: ({ signal }) => admin.getSettings({ signal }), enabled });
}

export function useAdminReports(range) {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'reports', range], queryFn: ({ signal }) => admin.getReports({ ...range, signal }), enabled });
}

export function useAdminMutations() {
  const qc = useQueryClient();
  const { key } = useKey();
  const refreshAll = () => qc.invalidateQueries({ queryKey: key });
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
    setSuspended: useMutation({ mutationFn: ({ id, suspended, reason }) => admin.setSuspended(id, suspended, reason), onSettled: refreshAll }),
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
    setProductBlocked: useMutation({ mutationFn: ({ productId, blocked, reason }) => admin.setProductBlocked(productId, blocked, reason), onSettled: refreshAll }),
    updateSettings: useMutation({ mutationFn: admin.updateSettings, onSuccess: (s) => qc.setQueryData([...key, 'settings'], s), onSettled: refreshAll }),
  };
}

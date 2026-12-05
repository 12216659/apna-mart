// F7 shopkeeper data hooks. Every mutation re-reads the affected server data (no local maths):
// order actions refresh the order, lists and dashboard; stock/product edits refresh products,
// dashboard (low stock) and history.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import * as shop from '../services/shopService';
import { PAGE_SIZE } from '../config/constants';

const pages = { initialPageParam: 1, getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined) };

function useShopKey() {
  const { user } = useAuth();
  return { key: ['shop', user?.id], enabled: user?.role === 'shopkeeper' && user?.approvalStatus === 'approved' };
}

export function useShopDashboard() {
  const { key, enabled } = useShopKey();
  return useQuery({ queryKey: [...key, 'dashboard'], queryFn: ({ signal }) => shop.getDashboard({ signal }), enabled, refetchInterval: 30_000 });
}

export function useShopStore() {
  const { key, enabled } = useShopKey();
  return useQuery({ queryKey: [...key, 'store'], queryFn: ({ signal }) => shop.getStore({ signal }), enabled });
}

export function useShopOrders(status) {
  const { key, enabled } = useShopKey();
  return useInfiniteQuery({
    queryKey: [...key, 'orders', status || 'all'],
    queryFn: ({ pageParam, signal }) => shop.getOrders({ status, page: pageParam, pageSize: PAGE_SIZE, signal }),
    enabled,
    // Polled so partner pickups / deliveries show up without a manual refresh (push/socket later).
    refetchInterval: status === 'new' || status === 'active' ? 20_000 : false,
    ...pages,
  });
}

export function useShopOrder(id) {
  const { key, enabled } = useShopKey();
  return useQuery({
    queryKey: [...key, 'order', id],
    queryFn: ({ signal }) => shop.getOrder(id, { signal }),
    enabled: enabled && Boolean(id),
    // Keep the status in step with the partner's app until the order is finished.
    refetchInterval: (q) => (['delivered', 'collected', 'cancelled', 'rejected'].includes(q.state.data?.status) ? false : 15_000),
  });
}

export function useShopProducts(filters) {
  const { key, enabled } = useShopKey();
  return useInfiniteQuery({
    queryKey: [...key, 'products', filters],
    queryFn: ({ pageParam, signal }) => shop.getProducts({ ...filters, page: pageParam, pageSize: PAGE_SIZE, signal }),
    enabled,
    ...pages,
  });
}

export function useShopProduct(id) {
  const { key, enabled } = useShopKey();
  return useQuery({ queryKey: [...key, 'product', id], queryFn: ({ signal }) => shop.getProduct(id, { signal }), enabled: enabled && Boolean(id) });
}

export function useStockHistory(id) {
  const { key, enabled } = useShopKey();
  return useInfiniteQuery({
    queryKey: [...key, 'stockHistory', id],
    queryFn: ({ pageParam, signal }) => shop.getStockHistory(id, { page: pageParam, signal }),
    enabled: enabled && Boolean(id),
    ...pages,
  });
}

export function useShopEarnings(range) {
  const { key, enabled } = useShopKey();
  return useQuery({ queryKey: [...key, 'earnings', range], queryFn: ({ signal }) => shop.getEarnings({ ...range, signal }), enabled });
}

/** Mutations; each one refreshes everything it can affect. */
export function useShopMutations() {
  const qc = useQueryClient();
  const { key } = useShopKey();
  const refresh = (...parts) => Promise.all(parts.map((p) => qc.invalidateQueries({ queryKey: [...key, p] })));

  return {
    updateStore: useMutation({
      mutationFn: shop.updateStore,
      onSuccess: (store) => {
        qc.setQueryData([...key, 'store'], store);
        return refresh('dashboard');
      },
    }),
    requestRange: useMutation({ mutationFn: shop.requestServiceRange, onSuccess: () => refresh('store') }),
    cancelRangeRequest: useMutation({ mutationFn: shop.cancelServiceRangeRequest, onSuccess: () => refresh('store') }),
    orderAction: useMutation({
      mutationFn: ({ id, action, reason }) => shop.orderAction(id, action, reason),
      onSuccess: (order) => {
        qc.setQueryData([...key, 'order', order.id], order);
        return refresh('orders', 'dashboard', 'earnings', 'products');
      },
      onError: (_e, { id }) => refresh('orders', 'dashboard').then(() => qc.invalidateQueries({ queryKey: [...key, 'order', id] })),
    }),
    verifyPickupOtp: useMutation({
      mutationFn: ({ id, otp }) => shop.verifyPickupOtp(id, otp),
      onSuccess: (order) => {
        qc.setQueryData([...key, 'order', order.id], order);
        return refresh('orders', 'dashboard');
      },
      // Attempts left changed (or the order moved on): show the backend's latest state.
      onError: (_e, { id }) => qc.invalidateQueries({ queryKey: [...key, 'order', id] }),
    }),
    saveProduct: useMutation({
      mutationFn: ({ id, ...fields }) => (id ? shop.updateProduct(id, fields) : shop.createProduct(fields)),
      onSuccess: (p) => {
        qc.setQueryData([...key, 'product', p.id], (old) => ({ ...(old || {}), ...p }));
        return refresh('products', 'dashboard', 'stockHistory');
      },
    }),
    deleteProduct: useMutation({
      mutationFn: shop.deleteProduct,
      onSuccess: (_r, id) => {
        qc.removeQueries({ queryKey: [...key, 'product', id] });
        return refresh('products', 'dashboard');
      },
    }),
    adjustStock: useMutation({
      mutationFn: ({ id, ...change }) => shop.adjustStock(id, change),
      onSuccess: (p) => {
        qc.setQueryData([...key, 'product', p.id], (old) => ({ ...(old || {}), ...p }));
        return refresh('products', 'dashboard', 'stockHistory');
      },
    }),
  };
}

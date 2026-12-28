// F6 data hooks: checkout preview, idempotent place-order, order list and order details.
import { useCallback, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useLocation } from '../context/LocationContext';
import * as orderService from '../services/orderService';
import { PAGE_SIZE } from '../config/constants';

/**
 * Server-computed checkout summary of one store's cart. Re-fetched whenever the cart changes (item count/subtotal)
 * or the chosen fulfilment/address changes, so the screen never shows stale totals.
 */
export function useCheckoutPreview({ storeId, fulfilment, addressId } = {}, { enabled = true } = {}) {
  const { user } = useAuth();
  const { itemCount, subtotal, fulfilment: saved } = useCart().cartFor(storeId);
  const { selected } = useLocation();
  const loc = selected ? `${selected.latitude},${selected.longitude}` : null;
  return useQuery({
    queryKey: ['checkoutPreview', user?.id, storeId ?? null, itemCount, subtotal, saved, fulfilment ?? null, addressId ?? null, loc],
    queryFn: ({ signal }) => orderService.getCheckoutPreview({ storeId, fulfilment, addressId, location: selected }, { signal }),
    enabled: Boolean(user) && itemCount > 0 && enabled,
    staleTime: 0,
    placeholderData: (prev) => prev, // keep the last summary visible while a new one loads
  });
}

/** Fingerprint of everything that defines the order; a change means a new attempt (new key). */
export const attemptFingerprint = (req) =>
  JSON.stringify([req.storeId, req.fulfilment, req.addressId || null, req.pickupSlot || null, req.paymentMethod, (req.instructions || '').trim(), req.expectedTotal]);

/**
 * Place order with an Idempotency-Key. The key is created on the first press and reused for
 * every retry of the same request (timeouts, network errors, app-level retries), so the backend
 * can never create a duplicate order. It is only replaced when the request itself changes.
 */
export function usePlaceOrder() {
  const qc = useQueryClient();
  const { refresh } = useCart();
  const { selected } = useLocation();
  const attempt = useRef(null); // { fingerprint, key }
  const [placing, setPlacing] = useState(false);
  const inFlight = useRef(false);

  const keyFor = useCallback((req) => {
    const fingerprint = attemptFingerprint(req);
    if (!attempt.current || attempt.current.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, key: orderService.newIdempotencyKey() };
    }
    return attempt.current.key;
  }, []);

  const place = useCallback(
    async (req) => {
      if (inFlight.current) return null; // double taps never send a second request
      inFlight.current = true;
      setPlacing(true);
      try {
        // The shopping location is re-checked by the backend but is not part of the attempt's identity.
        const order = await orderService.placeOrder({ ...req, location: selected }, keyFor(req));
        attempt.current = null; // done – the next checkout is a new attempt
        qc.setQueryData(['order', order.id], order);
        qc.invalidateQueries({ queryKey: ['orders'] });
        qc.invalidateQueries({ queryKey: ['checkoutPreview'] });
        // Stock changed – refresh product data the shopper may look at next.
        ['storeProducts', 'storeProduct', 'home', 'search', 'favourites'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
        refresh().catch(() => {});
        return order;
      } finally {
        inFlight.current = false;
        setPlacing(false);
      }
    },
    [keyFor, qc, refresh, selected]
  );

  return { place, placing, currentKey: () => attempt.current?.key ?? null };
}

export function useOrders(status) {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: ['orders', user?.id, status || 'all'],
    queryFn: ({ pageParam, signal }) => orderService.getOrders({ status, page: pageParam, pageSize: PAGE_SIZE, signal }),
    enabled: Boolean(user),
    initialPageParam: 1,
    getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined),
  });
}

export const PENDING_PAYMENT = 'pending_payment'; // online payment not verified yet; the shop can't see it
export const ACTIVE_STATUSES = [PENDING_PAYMENT, 'placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery'];
// The customer's delivery OTP is shown for the whole life of an active delivery order.
export const CODE_STATUSES = ['placed', 'confirmed', 'preparing', 'ready', 'assigned', 'picked_up', 'out_for_delivery'];
export const showsDeliveryCode = (status, fulfilment = 'delivery') => fulfilment === 'delivery' && CODE_STATUSES.includes(status);
export const isActive = (status) => ACTIVE_STATUSES.includes(status);
// Store pickup orders: the customer's pickup OTP is shown until the shopkeeper verifies it.
export const PICKUP_CODE_STATUSES = ['placed', 'confirmed', 'preparing', 'ready_for_pickup'];
export const showsPickupCode = (status, fulfilment) => fulfilment === 'pickup' && PICKUP_CODE_STATUSES.includes(status);

/** Order details; refreshes every 20 s while the order is still in progress. */
export function useOrder(orderId) {
  return useQuery({
    queryKey: ['order', orderId],
    queryFn: ({ signal }) => orderService.getOrder(orderId, { signal }),
    enabled: Boolean(orderId),
    refetchInterval: (q) => (isActive(q.state.data?.status) ? 20_000 : false),
  });
}

/**
 * Live tracking (F9). Polls GET /orders/:id/tracking at the backend's `pollAfterSeconds` while the
 * screen is mounted and the app is in the foreground; stops once the order is finished. A socket
 * (SOCKET_URL) can later push the same shape into this query with queryClient.setQueryData.
 */
export function useTracking(orderId) {
  return useQuery({
    queryKey: ['tracking', orderId],
    queryFn: ({ signal }) => orderService.getTracking(orderId, { signal }),
    enabled: Boolean(orderId),
    refetchInterval: (q) => {
      const d = q.state.data;
      if (d && !isActive(d.status)) return false;
      return (d?.pollAfterSeconds ?? 10) * 1000;
    },
    refetchIntervalInBackground: false,
  });
}

/** The customer's delivery code, only while a partner is on the job. */
export function useDeliveryCode(orderId, status, fulfilment) {
  const visible = showsDeliveryCode(status, fulfilment);
  return useQuery({
    queryKey: ['deliveryCode', orderId],
    queryFn: ({ signal }) => orderService.getDeliveryOtp(orderId, { signal }),
    enabled: Boolean(orderId) && visible,
    refetchInterval: visible ? 15_000 : false, // attempts left changes as the partner tries
  });
}

/** The customer's store-pickup OTP (separate from the delivery OTP); polled so "verified" shows up. */
export function usePickupCode(orderId, status, fulfilment) {
  const visible = showsPickupCode(status, fulfilment);
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['pickupCode', orderId],
    queryFn: async ({ signal }) => {
      const view = await orderService.getPickupOtp(orderId, { signal });
      // The shop verified it: refresh the order so its status moves on without waiting.
      if (view?.verified) ['order', 'tracking'].forEach((k) => qc.invalidateQueries({ queryKey: [k, orderId] }));
      return view;
    },
    enabled: Boolean(orderId) && visible,
    refetchInterval: (q) => (visible && !q.state.data?.verified ? 10_000 : false),
  });
}

export function useRegeneratePickupCode(orderId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => orderService.regeneratePickupOtp(orderId),
    onSuccess: (data) => qc.setQueryData(['pickupCode', orderId], data),
  });
}

/** Customer asks the backend for a new OTP (expired or locked); rate-limited server-side. */
export function useRegenerateDeliveryCode(orderId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => orderService.regenerateDeliveryOtp(orderId),
    onSuccess: (data) => qc.setQueryData(['deliveryCode', orderId], data),
  });
}

/** Payment of a prepaid order. Polls while it is open; the status only ever comes from the backend. */
export function usePayment(orderId) {
  return useQuery({
    queryKey: ['payment', orderId],
    queryFn: ({ signal }) => orderService.getPayment(orderId, { signal }),
    enabled: Boolean(orderId),
    staleTime: 0,
    refetchInterval: (q) => (q.state.data && q.state.data.orderStatus !== PENDING_PAYMENT ? false : 4_000),
  });
}

export function usePaymentActions(orderId) {
  const qc = useQueryClient();
  const { refresh } = useCart();
  const onSuccess = (data) => {
    qc.setQueryData(['payment', orderId], data);
    if (data?.orderStatus === PENDING_PAYMENT) return;
    ['orders', 'order', 'tracking', 'checkoutPreview', 'storeProducts', 'storeProduct', 'home'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    refresh().catch(() => {}); // a cancelled payment puts the items back in the cart
  };
  return {
    start: useMutation({ mutationFn: () => orderService.startPayment(orderId), onSuccess }),
    cancel: useMutation({ mutationFn: () => orderService.cancelPayment(orderId), onSuccess }),
    retry: useMutation({ mutationFn: () => orderService.retryPayment(orderId), onSuccess }),
    testResult: useMutation({ mutationFn: (result) => orderService.sendTestPaymentResult(orderId, result), onSuccess }),
  };
}

/** Puts a past order's items back in that store's cart (current prices and stock, backend rules). */
export function useReorder() {
  const qc = useQueryClient();
  const { apply } = useCart();
  return useMutation({
    mutationFn: (orderId) => orderService.reorder(orderId),
    onSuccess: (data) => {
      apply(data.cart);
      qc.invalidateQueries({ queryKey: ['checkoutPreview'] });
    },
  });
}

export function useRateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, rating }) => orderService.rateOrder(orderId, rating),
    onSuccess: (order) => {
      qc.setQueryData(['order', order.id], order);
      ['home', 'store', 'stores', 'storesAround'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
  });
}

export function useCancelOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, reason }) => orderService.cancelOrder(orderId, reason),
    onSuccess: (order) => {
      qc.setQueryData(['order', order.id], order);
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['tracking', order.id] });
      ['storeProducts', 'storeProduct', 'home'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
  });
}

// The four stages customers follow. Each stage lists the order statuses that mean it was reached.
const STAGES = {
  pickup: [
    ['placed', ['placed', 'confirmed']],
    ['packing', ['preparing']],
    ['ready', ['ready_for_pickup']],
    ['pickedUp', ['collected']],
  ],
  delivery: [
    ['accepted', ['confirmed', 'preparing']],
    ['packed', ['ready', 'assigned']],
    ['outForDelivery', ['picked_up', 'out_for_delivery']],
    ['delivered', ['delivered']],
  ],
};

/** [{ key, labelKey, at, done, current }] from the backend status history; nothing is guessed. */
export function progressStages(order) {
  if (!order) return [];
  const stages = STAGES[order.fulfilment === 'pickup' ? 'pickup' : 'delivery'];
  const history = order.statusHistory || [];
  const firstAt = (statuses) => history.find((h) => statuses.includes(h.status))?.at ?? null;
  const reached = stages.reduce((last, [, statuses], i) => (history.some((h) => statuses.includes(h.status)) ? i : last), -1);
  const finished = reached === stages.length - 1;
  return stages.map(([key, statuses], i) => ({ key, labelKey: `track.stage.${key}`, at: firstAt(statuses), done: i < reached || (i === reached && finished), current: i === reached && !finished }));
}

/** Timeline steps from the backend status history (delivery and pickup have different paths). */
export function buildSteps(order) {
  if (!order) return [];
  const pickup = order.fulfilment === 'pickup';
  const path = pickup ? ['placed', 'confirmed', 'preparing', 'ready_for_pickup', 'collected'] : ['placed', 'confirmed', 'preparing', 'ready', 'assigned', 'out_for_delivery', 'delivered'];
  const history = order.statusHistory || [];
  const at = (k) => [...history].reverse().find((h) => h.status === k)?.at ?? null;
  const reached = new Set(history.map((h) => h.status));
  if (reached.has('picked_up')) reached.add('assigned');
  const stopped = ['cancelled', 'rejected'].includes(order.status);
  const lastIdx = path.reduce((acc, k, i) => (reached.has(k) ? i : acc), 0);
  const steps = path.map((key, i) => ({ key, at: at(key), done: i < lastIdx || (i === lastIdx && !isActive(order.status) && !stopped), current: i === lastIdx && (isActive(order.status) || stopped) }));
  if (stopped) {
    const upto = steps.slice(0, lastIdx + 1).map((s) => ({ ...s, done: true, current: false }));
    return [...upto, { key: order.status, at: at(order.status), done: false, current: true }];
  }
  return steps;
}

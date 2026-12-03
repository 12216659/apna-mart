// F6 data hooks: checkout preview, idempotent place-order, order list and order details.
import { useCallback, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import * as orderService from '../services/orderService';
import { PAGE_SIZE } from '../config/constants';

/**
 * Server-computed checkout summary. Re-fetched whenever the cart changes (item count/subtotal)
 * or the chosen fulfilment/address changes, so the screen never shows stale totals.
 */
export function useCheckoutPreview({ fulfilment, addressId } = {}, { enabled = true } = {}) {
  const { user } = useAuth();
  const { cart, itemCount, subtotal } = useCart();
  return useQuery({
    queryKey: ['checkoutPreview', user?.id, cart.id ?? null, itemCount, subtotal, cart.fulfilment, fulfilment ?? null, addressId ?? null],
    queryFn: ({ signal }) => orderService.getCheckoutPreview({ fulfilment, addressId }, { signal }),
    enabled: Boolean(user) && itemCount > 0 && enabled,
    staleTime: 0,
    placeholderData: (prev) => prev, // keep the last summary visible while a new one loads
  });
}

/** Fingerprint of everything that defines the order; a change means a new attempt (new key). */
export const attemptFingerprint = (req) =>
  JSON.stringify([req.fulfilment, req.addressId || null, req.paymentMethod, (req.instructions || '').trim(), req.expectedTotal]);

/**
 * Place order with an Idempotency-Key. The key is created on the first press and reused for
 * every retry of the same request (timeouts, network errors, app-level retries), so the backend
 * can never create a duplicate order. It is only replaced when the request itself changes.
 */
export function usePlaceOrder() {
  const qc = useQueryClient();
  const { refresh } = useCart();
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
        const order = await orderService.placeOrder(req, keyFor(req));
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
    [keyFor, qc, refresh]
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

export function useOrder(orderId) {
  return useQuery({
    queryKey: ['order', orderId],
    queryFn: ({ signal }) => orderService.getOrder(orderId, { signal }),
    enabled: Boolean(orderId),
  });
}

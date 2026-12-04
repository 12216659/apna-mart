// F8 delivery-partner data hooks + foreground location sharing while online.
import { useEffect, useRef } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import * as delivery from '../services/deliveryService';
import * as locationService from '../services/locationService';
import { PAGE_SIZE } from '../config/constants';

function useKey() {
  const { user } = useAuth();
  return { key: ['delivery', user?.id], enabled: user?.role === 'delivery' && user?.approvalStatus === 'approved' };
}

export function useDeliveryDashboard() {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'dashboard'], queryFn: ({ signal }) => delivery.getDashboard({ signal }), enabled, refetchInterval: 20_000 });
}

export function useDeliveryMe() {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'me'], queryFn: ({ signal }) => delivery.getMe({ signal }), enabled });
}

/** Offers refresh every 15 s while online (push/socket "assignment:new" arrives in F11). */
export function useOffers(online) {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'offers'], queryFn: ({ signal }) => delivery.getOffers({ signal }), enabled: enabled && Boolean(online), refetchInterval: 15_000 });
}

export function useCurrentAssignment() {
  const { key, enabled } = useKey();
  return useQuery({ queryKey: [...key, 'current'], queryFn: ({ signal }) => delivery.getCurrent({ signal }), enabled, refetchInterval: 20_000 });
}

export function useAssignment(orderId) {
  const { key, enabled } = useKey();
  return useQuery({
    queryKey: [...key, 'assignment', orderId],
    queryFn: ({ signal }) => delivery.getAssignment(orderId, { signal }),
    enabled: enabled && Boolean(orderId),
    refetchInterval: (q) => (['delivered', 'cancelled', 'rejected'].includes(q.state.data?.status) ? false : 20_000),
  });
}

export function useDeliveryHistory() {
  const { key, enabled } = useKey();
  return useInfiniteQuery({
    queryKey: [...key, 'history'],
    queryFn: ({ pageParam, signal }) => delivery.getHistory({ page: pageParam, pageSize: PAGE_SIZE, signal }),
    enabled,
    initialPageParam: 1,
    getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined),
  });
}

export function useDeliveryMutations() {
  const qc = useQueryClient();
  const { key } = useKey();
  const refreshAll = () => qc.invalidateQueries({ queryKey: key });
  const putAssignment = (a) => {
    if (a?.orderId) qc.setQueryData([...key, 'assignment', a.orderId], a);
    return refreshAll();
  };
  return {
    setOnline: useMutation({ mutationFn: delivery.setOnline, onSettled: refreshAll }),
    accept: useMutation({ mutationFn: delivery.acceptOffer, onSuccess: putAssignment, onError: refreshAll }),
    decline: useMutation({ mutationFn: delivery.declineOffer, onSettled: refreshAll }),
    pickup: useMutation({ mutationFn: delivery.confirmPickup, onSuccess: putAssignment, onError: refreshAll }),
    release: useMutation({ mutationFn: ({ orderId, reason }) => delivery.releaseAssignment(orderId, reason), onSettled: refreshAll }),
    // A wrong code is a normal outcome (attempts left), so only refresh on success.
    deliver: useMutation({ mutationFn: ({ orderId, otp }) => delivery.deliver(orderId, otp), onSuccess: putAssignment }),
  };
}

/**
 * While `online`, watches the device position in the foreground and sends it to the backend
 * (throttled by the watcher: ~15 s / 25 m). Stops as soon as the partner goes offline, logs out
 * or the component unmounts. Requires location permission to already be granted.
 */
export function useLocationSharing(online, { onError } = {}) {
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  });
  useEffect(() => {
    if (!online) return undefined;
    let stop = null;
    let cancelled = false;
    (async () => {
      try {
        if ((await locationService.getPermission()) !== locationService.PERMISSION.GRANTED) throw Object.assign(new Error('permission'), { permission: true });
        const s = await locationService.watchPosition((fix) => {
          delivery.sendLocation(fix).catch((e) => errorRef.current?.(e));
        });
        if (cancelled) s();
        else stop = s;
      } catch (e) {
        errorRef.current?.(e);
      }
    })();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [online]);
}

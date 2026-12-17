import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { getLiveAddress, listen } from '../services/liveService';

const AFFECTED = ['orders', 'order', 'tracking', 'deliveryCode', 'pickupCode', 'payment', 'supportRequests', 'shop', 'delivery'];
const GATHER_MS = 400; // one action can send several signals

/** Refreshes orders and notifications on screen as soon as the backend says something changed for this user. */
export default function useLiveUpdates() {
  const { user } = useAuth();
  const { refresh } = useNotifications();
  const qc = useQueryClient();
  const userId = user?.role === 'admin' ? null : user?.id;

  useEffect(() => {
    if (!userId) return undefined;
    let stop = null;
    let ended = false;
    let timer = null;
    const changed = () => {
      if (timer || ended) return;
      timer = setTimeout(() => {
        timer = null;
        refresh();
        AFFECTED.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      }, GATHER_MS);
    };
    getLiveAddress()
      .then((address) => {
        if (!ended && address?.topic) stop = listen(address, changed);
      })
      .catch(() => {}); // polling still keeps the screens up to date
    return () => {
      ended = true;
      clearTimeout(timer);
      stop?.();
    };
  }, [userId, refresh, qc]);
}

export function LiveUpdates() {
  useLiveUpdates();
  return null;
}

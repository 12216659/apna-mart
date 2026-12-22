import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { getLiveAddress, listen } from '../services/liveService';

const AFFECTED = ['orders', 'order', 'tracking', 'deliveryCode', 'pickupCode', 'payment', 'supportRequests', 'shop', 'delivery', 'admin'];
/** What a shop's change (prices, stock, products, opening) can alter on screen, for customers, shops and admins. */
const SHOP_CHANGE = ['home', 'stores', 'storesAround', 'store', 'storeProduct', 'storeProducts', 'search', 'categories', 'favourites', 'shop', 'admin'];
const GATHER_MS = 400; // one action can send several signals

/**
 * Refreshes what is on screen as soon as the backend says something changed: this person's orders and
 * notifications (and, for admins, the console), or any shop's prices, stock, products or opening.
 * Only screens that are open reload; the rest reload when next shown.
 */
export default function useLiveUpdates() {
  const { user } = useAuth();
  const { refresh } = useNotifications();
  const qc = useQueryClient();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return undefined;
    let stop = null;
    let ended = false;
    const timers = {};
    /** One refresh per burst of signals (one action can send several). */
    const gathered = (name, run) => () => {
      if (timers[name] || ended) return;
      timers[name] = setTimeout(() => {
        timers[name] = null;
        run();
      }, GATHER_MS);
    };
    const changed = gathered('mine', () => {
      refresh();
      AFFECTED.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    });
    const shopChanged = gathered('shops', () => SHOP_CHANGE.forEach((k) => qc.invalidateQueries({ queryKey: [k] })));
    getLiveAddress()
      .then((address) => {
        if (!ended && address?.topic) stop = listen(address, changed, shopChanged);
      })
      .catch(() => {}); // polling still keeps the screens up to date
    return () => {
      ended = true;
      Object.values(timers).forEach(clearTimeout);
      stop?.();
    };
  }, [userId, refresh, qc]);
}

export function LiveUpdates() {
  useLiveUpdates();
  return null;
}

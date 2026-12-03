// Favourites (F5): saved stores + store-specific products, kept on the backend per user.
// Hearts update instantly (optimistic) and roll back with a toast if the server refuses.
// Keyed by user so one account's favourites never show for another after logout/login.
import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../context/AuthContext';
import { useLocation } from '../context/LocationContext';
import { useToast } from '../components/common/Toast';
import * as favouriteService from '../services/favouriteService';
import { errorMessage } from '../utils/errorMessage';
import { ROLES } from '../config/constants';
import { locKey } from './useCatalog';

const EMPTY = { stores: [], products: [] };

/** `kind` is 'stores' or 'products'; for products the id is the store product id (`item.id`). */
export function applyToggle(data, kind, item, on) {
  const base = data || EMPTY;
  const list = base[kind] || [];
  const without = list.filter((x) => x.id !== item.id);
  return { ...base, [kind]: on ? [{ ...item, inRange: item.inRange ?? true }, ...without] : without };
}

export default function useFavourites() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { selected } = useLocation();
  const [pending, setPending] = useState({}); // `${kind}:${id}` → true while saving
  const isCustomer = user?.role === ROLES.CUSTOMER;
  const userKey = ['favourites', user?.id];

  const query = useQuery({
    queryKey: [...userKey, locKey(selected)],
    queryFn: ({ signal }) => favouriteService.getFavourites(selected, { signal }),
    enabled: isCustomer,
  });
  const data = query.data || EMPTY;

  const isFavourite = useCallback((kind, id) => Boolean(id && (query.data?.[kind] || []).some((x) => x.id === id)), [query.data]);

  const toggle = useCallback(
    async (kind, item) => {
      const key = `${kind}:${item.id}`;
      if (!isCustomer || pending[key]) return;
      const on = !isFavourite(kind, item.id);
      setPending((p) => ({ ...p, [key]: true }));
      await qc.cancelQueries({ queryKey: userKey });
      const snapshot = qc.getQueriesData({ queryKey: userKey });
      qc.setQueriesData({ queryKey: userKey }, (old) => applyToggle(old, kind, item, on));
      try {
        await (on ? favouriteService.addFavourite(kind, item.id) : favouriteService.removeFavourite(kind, item.id));
        toast.show(on ? t('favourites.added') : t('favourites.removed'), 'success', 1500);
      } catch (e) {
        snapshot.forEach(([k, v]) => qc.setQueryData(k, v));
        toast.show(e?.code === 'FAVOURITES_LIMIT' ? t('favourites.limit') : errorMessage(e, t), 'error');
      } finally {
        setPending(({ [key]: _done, ...rest }) => rest);
        qc.invalidateQueries({ queryKey: userKey });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isCustomer, pending, isFavourite, qc, toast, t, user?.id]
  );

  return {
    ...query,
    data,
    enabled: isCustomer,
    isFavourite,
    isPending: (kind, id) => Boolean(pending[`${kind}:${id}`]),
    toggle,
  };
}

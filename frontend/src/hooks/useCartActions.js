// One place for "Add / + / −" behaviour on any product, including friendly error toasts.
// Products from different stores go into separate carts, so nothing is ever replaced.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { busyKey, useCart } from '../context/CartContext';
import { useToast } from '../components/common/Toast';
import { errorMessage } from '../utils/errorMessage';

export default function useCartActions() {
  const { t } = useTranslation();
  const toast = useToast();
  const { addItem, setQuantity, quantityOf, busy } = useCart();

  const showError = useCallback(
    (e) => {
      if (e?.code === 'QUANTITY_UNAVAILABLE' && e.details?.availableQuantity != null) toast.show(t('cart.qtyLimit', { count: e.details.availableQuantity }), 'info');
      else if (e?.code === 'OUT_OF_STOCK') toast.show(t('cart.outOfStock'), 'info');
      else if (e?.code === 'STORE_CLOSED') toast.show(t('cart.storeClosed'), 'info');
      else if (e?.code === 'STORE_OUT_OF_RANGE') toast.show(t('store.outOfRange'), 'info', 4000);
      else toast.show(errorMessage(e, t), 'error');
    },
    [t, toast]
  );

  const add = useCallback(
    async (product, { fulfilment } = {}) => {
      try {
        await addItem({ storeId: product.storeId, productId: product.productId, fulfilment });
      } catch (e) {
        showError(e);
      }
    },
    [addItem, showError]
  );

  const change = useCallback(
    async (product, delta) => {
      try {
        await setQuantity(product.storeId, product.productId, Math.max(0, quantityOf(product.storeId, product.productId) + delta));
      } catch (e) {
        showError(e);
      }
    },
    [setQuantity, quantityOf, showError]
  );

  return {
    add,
    increment: (p) => change(p, 1),
    decrement: (p) => change(p, -1),
    quantityOf: (p) => quantityOf(p.storeId, p.productId),
    isBusy: (p) => Boolean(busy[busyKey(p.storeId, p.productId)]),
  };
}

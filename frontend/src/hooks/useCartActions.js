// One place for "Add / + / −" behaviour on any product, including friendly error toasts.
// Products from different stores go into separate carts, so nothing is ever replaced.
// A product sold in several sizes (`variants`) opens the size sheet instead: + and − can't know which size.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { busyKey, useCart } from '../context/CartContext';
import { useSizePicker } from '../context/SizePickerContext';
import { useToast } from '../components/common/Toast';
import { errorMessage } from '../utils/errorMessage';

export default function useCartActions() {
  const { t } = useTranslation();
  const toast = useToast();
  const { addItem, setQuantity, quantityOf, busy } = useCart();
  const pickSize = useSizePicker();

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
      if (pickSize && product.variants?.length) return pickSize(product, { fulfilment });
      try {
        await addItem({ storeId: product.storeId, productId: product.productId, fulfilment });
      } catch (e) {
        showError(e);
      }
    },
    [addItem, showError, pickSize]
  );

  const change = useCallback(
    async (product, delta) => {
      if (pickSize && product.variants?.length) return pickSize(product);
      try {
        await setQuantity(product.storeId, product.productId, Math.max(0, quantityOf(product.storeId, product.productId) + delta));
      } catch (e) {
        showError(e);
      }
    },
    [setQuantity, quantityOf, showError, pickSize]
  );

  return {
    add,
    increment: (p) => change(p, 1),
    decrement: (p) => change(p, -1),
    /** Units in the cart; of all sizes together when there are several. */
    quantityOf: (p) => (p.variants?.length ? p.variants.reduce((n, v) => n + quantityOf(p.storeId, v.productId), 0) : quantityOf(p.storeId, p.productId)),
    isBusy: (p) => Boolean(busy[busyKey(p.storeId, p.productId)]),
  };
}

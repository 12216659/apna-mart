// One place for "Add / + / −" behaviour on any product, including the one-cart-one-store
// confirmation and friendly error toasts. Screens render <ConfirmDialog {...switchDialog} />.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCart } from '../context/CartContext';
import { useToast } from '../components/common/Toast';
import { errorMessage } from '../utils/errorMessage';

export default function useCartActions() {
  const { t } = useTranslation();
  const toast = useToast();
  const { addItem, setQuantity, quantityOf, busy } = useCart();
  const [pendingSwitch, setPendingSwitch] = useState(null); // { currentStore, replace }
  const [replacing, setReplacing] = useState(false);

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
        const res = await addItem({ storeId: product.storeId, productId: product.productId, fulfilment });
        if (res.conflict) setPendingSwitch(res.conflict);
      } catch (e) {
        showError(e);
      }
    },
    [addItem, showError]
  );

  const change = useCallback(
    async (product, delta) => {
      try {
        await setQuantity(product.productId, Math.max(0, quantityOf(product.productId, product.storeId) + delta));
      } catch (e) {
        showError(e);
      }
    },
    [setQuantity, quantityOf, showError]
  );

  const confirmSwitch = useCallback(async () => {
    if (!pendingSwitch) return;
    setReplacing(true);
    try {
      await pendingSwitch.replace();
      toast.show(t('cart.added'), 'success');
    } catch (e) {
      showError(e);
    } finally {
      setReplacing(false);
      setPendingSwitch(null);
    }
  }, [pendingSwitch, showError, t, toast]);

  const switchDialog = {
    visible: Boolean(pendingSwitch),
    title: t('cart.switchTitle'),
    message: t('cart.switchBody', { store: pendingSwitch?.currentStore?.name ?? '' }),
    confirmLabel: t('cart.switchConfirm'),
    destructive: true,
    loading: replacing,
    onCancel: () => setPendingSwitch(null),
    onConfirm: confirmSwitch,
  };

  return {
    add,
    increment: (p) => change(p, 1),
    decrement: (p) => change(p, -1),
    quantityOf: (p) => quantityOf(p.productId, p.storeId),
    isBusy: (p) => Boolean(busy[p.productId]),
    switchDialog,
  };
}

// Cart (F6): one store's items with steppers, delivery/pickup choice, server totals and
// blockers (store closed, minimum order, unavailable items) from POST /checkout/preview.
// Nothing here is computed locally; every change re-fetches the backend summary.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AppText, Avatar, Button, Card, ConfirmDialog, EmptyState, ErrorState, Header, InlineAlert, Screen, SectionHeader, Skeleton, useToast } from '../../../components/common';
import CartItemRow from '../../../components/order/CartItemRow';
import PriceBreakdown from '../../../components/order/PriceBreakdown';
import DeliveryMethodSelector from '../../../components/store/DeliveryMethodSelector';
import useCartActions from '../../../hooks/useCartActions';
import { useCheckoutPreview } from '../../../hooks/useOrders';
import { useCart } from '../../../context/CartContext';
import { errorMessage } from '../../../utils/errorMessage';
import { formatCurrency } from '../../../utils/format';
import { colors, pastelFor, radius, shadows, spacing } from '../../../theme';

// Address problems are solved on the Checkout screen, not here.
const CART_BLOCKERS = ['STORE_CLOSED', 'ITEM_UNAVAILABLE', 'BELOW_MINIMUM'];

export function cartBlockers(preview) {
  return (preview?.blockers || []).filter((b) => CART_BLOCKERS.includes(b.code));
}

export function fulfilmentOptionsFrom(preview, t) {
  const o = preview?.fulfilmentOptions;
  if (!o) return [];
  return [
    {
      method: 'delivery',
      available: o.delivery?.available,
      feeLabel: o.delivery?.feeLabel,
      description: o.delivery?.available ? o.delivery?.description : t('store.notOffered'),
    },
    {
      method: 'pickup',
      available: o.pickup?.available,
      feeLabel: null,
      description: o.pickup?.available ? o.pickup?.instructions : t('store.notOffered'),
    },
  ];
}

export default function CartScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const cartState = useCart();
  const cart = useCartActions();
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const { cart: c, itemCount } = cartState;
  const preview = useCheckoutPreview({ fulfilment: c.fulfilment });
  const p = preview.data;
  const blockers = cartBlockers(p);
  const issues = Object.fromEntries((p?.items || []).map((i) => [i.productId, i.issue]));

  const changeFulfilment = async (m) => {
    try {
      await cartState.setFulfilment(m);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const clearCart = async () => {
    setClearing(true);
    try {
      await cartState.clear();
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    } finally {
      setClearing(false);
      setConfirmClear(false);
    }
  };

  if (!itemCount) {
    return (
      <Screen>
        <Header title={t('cart.title')} back />
        {cartState.loadError ? (
          <ErrorState error={cartState.loadError} onRetry={() => cartState.refresh().catch(() => {})} />
        ) : (
          <EmptyState
            icon="cart-outline"
            title={t('cart.emptyTitle')}
            body={t('cart.emptyBody')}
            actionLabel={t('product.browseStores')}
            onAction={() => navigation.navigate('CustomerTabs', { screen: 'StoresTab' })}
          />
        )}
      </Screen>
    );
  }

  const storeId = c.store?.id;
  const asProduct = (item) => ({ ...item, storeId });
  const canContinue = Boolean(p) && blockers.length === 0 && !preview.isFetching;

  return (
    <Screen padded={false}>
      <Header title={t('cart.title')} back right={<Button title={t('cart.clear')} variant="ghost" size="sm" fullWidth={false} onPress={() => setConfirmClear(true)} testID="cart-clear" />} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <Card elevated style={styles.store}>
            <View style={styles.storeRow}>
              <Avatar name={c.store?.name} uri={c.store?.logoUrl} size={48} shape="square" background={pastelFor(storeId)} />
              <View style={styles.flex}>
                <AppText variant="caption" color={colors.textSecondary}>
                  {t('cart.from')}
                </AppText>
                <AppText variant="h3" numberOfLines={1}>
                  {c.store?.name}
                </AppText>
              </View>
              <Button title={t('cart.addMore')} variant="secondary" size="sm" fullWidth={false} icon="add" onPress={() => navigation.navigate('StoreDetails', { storeId })} />
            </View>
          </Card>

          {p ? (
            <>
              <SectionHeader title={t('store.fulfilment')} />
              <DeliveryMethodSelector options={fulfilmentOptionsFrom(p, t)} value={c.fulfilment} onChange={changeFulfilment} />
            </>
          ) : null}

          <SectionHeader title={t('cart.items', { count: itemCount })} />
          <Card padded={false} style={styles.items}>
            {c.items.map((item) => (
              <CartItemRow
                key={item.productId}
                item={item}
                issue={issues[item.productId]}
                busy={cart.isBusy(item)}
                onPress={() =>
                  navigation.navigate('ProductDetails', {
                    storeId,
                    productId: item.productId,
                  })
                }
                onIncrement={() => cart.increment(asProduct(item))}
                onDecrement={() => cart.decrement(asProduct(item))}
              />
            ))}
          </Card>

          {blockers.map((b) => (
            <InlineAlert key={b.code} tone="warning" message={b.message} style={styles.alert} />
          ))}

          <SectionHeader title={t('checkout.bill')} />
          {preview.isLoading ? (
            <Skeleton height={80} borderRadius={radius.lg} />
          ) : preview.error ? (
            <ErrorState error={preview.error} onRetry={preview.refetch} />
          ) : p ? (
            <Card style={styles.bill}>
              <PriceBreakdown lines={p.priceLines} total={p.total} />
            </Card>
          ) : null}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.barWrap}>
        <View style={styles.bar}>
          <View style={styles.flex}>
            <AppText variant="caption" color={colors.textSecondary}>
              {t('order.total')}
            </AppText>
            <AppText variant="h2">{p ? formatCurrency(p.total) : '—'}</AppText>
          </View>
          <Button title={t('cart.checkout')} icon="arrow-forward" fullWidth={false} disabled={!canContinue} onPress={() => navigation.navigate('Checkout')} testID="cart-checkout" />
        </View>
      </SafeAreaView>

      <ConfirmDialog
        visible={confirmClear}
        title={t('cart.clearTitle')}
        message={t('cart.clearBody', { store: c.store?.name ?? '' })}
        confirmLabel={t('cart.clear')}
        destructive
        loading={clearing}
        onCancel={() => setConfirmClear(false)}
        onConfirm={clearCart}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: spacing.screen },
  content: {
    paddingHorizontal: spacing.screen,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  scroll: { paddingBottom: 140 },
  flex: { flex: 1 },
  store: { marginTop: spacing.xs },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  items: { paddingHorizontal: spacing.md },
  alert: { marginTop: spacing.md },
  bill: { marginBottom: spacing.lg },
  barWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.screen,
    backgroundColor: colors.background,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...shadows.raised,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
});

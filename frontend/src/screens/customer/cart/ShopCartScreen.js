// Cart summary of ONE shop (params: { storeId }): its items with steppers, delivery/pickup choice
// (only what the shop offers), where to collect a pickup, server totals and
// blockers (store closed, minimum order, unavailable items) from POST /checkout/preview.
// Nothing here is computed locally; every change re-fetches the backend summary.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AppText, Avatar, Button, Card, ConfirmDialog, EmptyState, ErrorState, Header, InlineAlert, Screen, SectionHeader, Skeleton, useToast } from '../../../components/common';
import CartItemRow from '../../../components/order/CartItemRow';
import PickupPlaceCard from '../../../components/order/PickupPlaceCard';
import PriceBreakdown from '../../../components/order/PriceBreakdown';
import DeliveryMethodSelector from '../../../components/store/DeliveryMethodSelector';
import useCartActions from '../../../hooks/useCartActions';
import { useCheckoutPreview } from '../../../hooks/useOrders';
import { busyKey, useCart } from '../../../context/CartContext';
import { errorMessage } from '../../../utils/errorMessage';
import { formatCurrency } from '../../../utils/format';
import { colors, pastelFor, radius, shadows, spacing } from '../../../theme';

// Address problems are solved on the Checkout screen, not here.
const CART_BLOCKERS = ['STORE_CLOSED', 'STORE_UNAVAILABLE', 'STORE_OUT_OF_RANGE', 'ITEM_UNAVAILABLE', 'BELOW_MINIMUM'];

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

export default function ShopCartScreen({ navigation, route }) {
  const { storeId } = route.params || {};
  const { t } = useTranslation();
  const toast = useToast();
  const cartState = useCart();
  const cart = useCartActions();
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const c = cartState.cartFor(storeId);
  const { itemCount } = c;
  const preview = useCheckoutPreview({ storeId, fulfilment: c.fulfilment });
  const p = preview.data;
  const blockers = cartBlockers(p);
  const issues = Object.fromEntries((p?.items || []).map((i) => [i.productId, i.issue]));

  const changeFulfilment = async (m) => {
    try {
      await cartState.setFulfilment(storeId, m);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const clearCart = async () => {
    setClearing(true);
    try {
      await cartState.clearStore(storeId);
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
        <Header title={t('cart.summary')} back />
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

  const asProduct = (item) => ({ ...item, storeId });
  const isPickup = c.fulfilment === 'pickup';
  const switching = Boolean(cartState.busy[busyKey(storeId, '__fulfilment')]);
  const canContinue = Boolean(p) && blockers.length === 0 && !preview.isFetching && !switching;

  return (
    <Screen padded={false}>
      <Header title={t('cart.summary')} subtitle={c.store?.name} back right={<Button title={t('cart.clear')} variant="ghost" size="sm" fullWidth={false} onPress={() => setConfirmClear(true)} testID="cart-clear" />} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <Card elevated style={styles.store}>
            <View style={styles.storeRow}>
              <Avatar name={c.store?.name} uri={c.store?.logoUrl} size={48} shape="square" background={pastelFor(storeId)} />
              <View style={styles.storeName}>
                <AppText variant="caption" color={colors.textSecondary}>
                  {t('cart.from')}
                </AppText>
                <AppText variant="h3" numberOfLines={2}>
                  {c.store?.name}
                </AppText>
              </View>
              <Button title={t('cart.addMore')} variant="secondary" size="sm" fullWidth={false} icon="add" onPress={() => navigation.navigate('StoreDetails', { storeId })} />
            </View>
          </Card>

          {p ? (
            <>
              <SectionHeader title={t('store.fulfilment')} />
              <DeliveryMethodSelector options={fulfilmentOptionsFrom(p, t).filter((o) => o.available)} value={c.fulfilment} onChange={changeFulfilment} />
              <AppText variant="caption" color={colors.textSecondary} style={styles.offerNote}>
                {t('cart.optionsNote')}
              </AppText>
              {isPickup && p.pickup ? (
                <>
                  <SectionHeader title={t('checkout.pickupFrom')} />
                  <PickupPlaceCard name={p.store.name} address={p.pickup.storeAddress} point={p.pickup} travel={p.pickup.travel} testID="cart-pickup" />
                </>
              ) : null}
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
          <Button title={t(isPickup ? 'cart.toPickup' : 'cart.toDelivery')} iconRight="arrow-forward" fullWidth={false} disabled={!canContinue} onPress={() => navigation.navigate('Checkout', { storeId })} testID="cart-checkout" />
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
  content: {
    paddingHorizontal: spacing.screen,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  scroll: { paddingBottom: 140 },
  flex: { flex: 1 },
  store: { marginTop: spacing.xs },
  storeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  storeName: { flex: 1, minWidth: 120 }, // on narrow phones the button moves to the next line
  items: { paddingHorizontal: spacing.md },
  offerNote: { marginTop: spacing.sm },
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

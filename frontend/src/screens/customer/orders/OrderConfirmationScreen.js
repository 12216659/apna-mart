// Order confirmation (F6) – always re-fetched from GET /orders/:id, never built from local state.
// Also serves as the basic order view from My Orders until full Order details arrive in F9.
// params: { orderId, justPlaced?, paidNow? } – paidNow: opens with the "Payment successful" animation.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, EmptyState, ErrorState, Header, InlineAlert, Screen, SectionHeader, Skeleton } from '../../../components/common';
import CartItemRow from '../../../components/order/CartItemRow';
import DeliveryCodeCard from '../../../components/order/DeliveryCodeCard';
import PaymentInfoCard from '../../../components/order/PaymentInfoCard';
import PaymentSuccess from '../../../components/order/PaymentSuccess';
import { slotLabel } from '../../../components/order/PickupSlots';
import PriceBreakdown from '../../../components/order/PriceBreakdown';
import StatusBadge from '../../../components/order/StatusBadge';
import { useOrder } from '../../../hooks/useOrders';
import { useLanguage } from '../../../context/LanguageContext';
import { formatAddress } from '../../../utils/address';
import { formatCurrency, formatDateTime } from '../../../utils/format';
import { colors, radius, spacing } from '../../../theme';

export default function OrderConfirmationScreen({ navigation, route }) {
  const { orderId, justPlaced: fromCheckout = false, paidNow = false } = route.params || {};
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const order = useOrder(orderId);
  const o = order.data;
  const [celebrating, setCelebrating] = useState(Boolean(paidNow));
  // Cancelled while this page is open (by the shop or Apna Mart): show the order, not "Order placed!".
  const justPlaced = fromCheckout && !['cancelled', 'rejected'].includes(o?.status);

  const goHome = () => navigation.navigate('CustomerTabs', { screen: 'HomeTab' });
  const goOrders = () => navigation.navigate('CustomerTabs', { screen: 'OrdersTab' });
  const back = () => (navigation.canGoBack() ? navigation.goBack() : goOrders());

  if (order.isLoading) {
    return (
      <Screen>
        <Header title={justPlaced ? '' : t('orders.order')} back onBack={back} />
        <Skeleton height={160} borderRadius={radius.xl} />
        <Skeleton height={120} borderRadius={radius.lg} style={styles.gapLg} />
      </Screen>
    );
  }
  if (order.error || !o) {
    return (
      <Screen>
        <Header title={t('orders.order')} back onBack={back} />
        {order.error?.code === 'NOT_FOUND' || !o ? (
          <EmptyState icon="receipt-outline" title={t('orders.notFound')} body="" actionLabel={t('orders.myOrders')} onAction={goOrders} />
        ) : (
          <ErrorState error={order.error} onRetry={order.refetch} />
        )}
      </Screen>
    );
  }

  const isPickup = o.fulfilment === 'pickup';
  const wasPaid = ['paid', 'refund_pending', 'refunded'].includes(o.payment?.status);

  return (
    <Screen padded={false}>
      <Header title={justPlaced ? '' : t('orders.orderNumber', { number: o.orderNumber })} back={!justPlaced} onBack={back} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          {justPlaced ? (
            <View style={styles.hero} accessible accessibilityRole="header" accessibilityLabel={`${t('orders.placedTitle')}. ${t('orders.orderNumber', { number: o.orderNumber })}`}>
              <View style={styles.tick}>
                <Ionicons name="checkmark" size={44} color={colors.textOnPrimary} />
              </View>
              <AppText variant="h1" style={styles.center}>
                {t('orders.placedTitle')}
              </AppText>
              <AppText variant="body" color={colors.textSecondary} style={[styles.center, styles.gapXs]}>
                {isPickup ? t('orders.placedBodyPickup', { store: o.store.name }) : t('orders.placedBodyDelivery', { store: o.store.name })}
              </AppText>
              <AppText variant="h3" style={[styles.center, styles.gapMd]}>
                {t('orders.orderNumber', { number: o.orderNumber })}
              </AppText>
            </View>
          ) : null}

          <Card elevated style={styles.gapLg}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppText variant="h3">{o.store.name}</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {formatDateTime(o.placedAt, lang)}
                </AppText>
              </View>
              <StatusBadge status={o.status} pickupVerified={Boolean(o.pickupVerifiedAt)} />
            </View>
            <View style={[styles.row, styles.gapMd]}>
              <Ionicons name="cash-outline" size={18} color={colors.primary} />
              <AppText variant="bodySm" style={styles.flex}>
                {t(wasPaid ? 'orders.paidWith' : 'orders.payOnArrival', {
                  amount: formatCurrency(wasPaid ? o.total : (o.payment?.amountDue ?? o.total)),
                  method: t(`payment.method.${o.payment?.method}`, { defaultValue: o.payment?.label ?? '' }),
                })}
              </AppText>
            </View>
            {o.pickupSlot ? (
              <View style={[styles.row, styles.gapXs]}>
                <Ionicons name="time-outline" size={18} color={colors.primary} />
                <AppText variant="bodySm" style={styles.flex}>
                  {t('pickup.at', { time: slotLabel(o.pickupSlot, t, lang) })}
                </AppText>
              </View>
            ) : null}
          </Card>

          {o.status === 'rejected' && o.rejectReason ? (
            <InlineAlert
              tone="danger"
              message={t('orders.rejectedBy', {
                store: o.store.name,
                reason: o.rejectReason,
              })}
              style={styles.gapMd}
            />
          ) : null}

          <View style={styles.gapMd}>
            <DeliveryCodeCard orderId={o.id} status={o.status} fulfilment={o.fulfilment} testID="confirmation-delivery-code" />
          </View>

          <SectionHeader title={isPickup ? t('checkout.pickupFrom') : t('checkout.deliverTo')} />
          <Card>
            {isPickup ? (
              <>
                <AppText variant="bodyMedium">{o.store.name}</AppText>
                <AppText variant="bodySm" color={colors.textSecondary}>
                  {o.pickup?.storeAddress}
                </AppText>
                {o.pickup?.instructions ? (
                  <AppText variant="bodySm" style={styles.gapXs}>
                    {o.pickup.instructions}
                  </AppText>
                ) : null}
              </>
            ) : (
              <>
                <AppText variant="bodyMedium">{t(`address.types.${o.address?.type}`, { defaultValue: '' })}</AppText>
                <AppText variant="bodySm" color={colors.textSecondary}>
                  {o.address ? formatAddress(o.address) : ''}
                </AppText>
              </>
            )}
            {o.instructions ? (
              <AppText variant="caption" color={colors.textSecondary} style={styles.gapXs}>
                {t('orders.yourNote', { note: o.instructions })}
              </AppText>
            ) : null}
          </Card>

          <SectionHeader title={t('cart.items', { count: o.itemCount })} />
          {o.items.map((item) => (
            <CartItemRow key={item.productId} item={item} />
          ))}

          <SectionHeader title={t('checkout.bill')} />
          <Card>
            <PriceBreakdown lines={o.priceLines} total={o.total} />
          </Card>

          <SectionHeader title={t('checkout.payment')} />
          <PaymentInfoCard order={o} />

          <View style={styles.actions}>
            <Button title={isPickup ? t('track.viewPickup') : t('track.track')} icon="navigate" onPress={() => navigation.navigate('OrderTracking', { orderId: o.id })} testID="confirmation-track" />
            <Button title={t('orders.viewMyOrders')} variant="secondary" onPress={goOrders} testID="confirmation-orders" />
            <Button title={t('orders.continueShopping')} variant="ghost" onPress={goHome} testID="confirmation-home" />
          </View>
        </View>
      </ScrollView>
      {celebrating && justPlaced && wasPaid ? <PaymentSuccess amount={formatCurrency(o.total)} detail={t('orders.orderNumber', { number: o.orderNumber })} onDone={() => setCelebrating(false)} /> : null}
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
  scroll: { paddingBottom: spacing.xxxl },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  center: { textAlign: 'center' },
  gapXs: { marginTop: spacing.xs },
  gapMd: { marginTop: spacing.md },
  gapLg: { marginTop: spacing.lg },
  hero: { alignItems: 'center', paddingVertical: spacing.lg },
  tick: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  actions: { gap: spacing.md, marginTop: spacing.xl },
});

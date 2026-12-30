// Order details: live status and arrival estimate (refreshes while active), "Track order", the order's
// OTP, progress, store / address / pickup time and directions, items, bill, payment ids, "Cancel order"
// while the store hasn't accepted yet, and "Get help" / "Reorder" once it is over. params: { orderId }
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, BottomSheet, Button, Card, Chip, EmptyState, ErrorState, Header, InlineAlert, Input, Screen, SectionHeader, Skeleton, useToast } from '../../../components/common';
import CartItemRow from '../../../components/order/CartItemRow';
import DeliveryCodeCard from '../../../components/order/DeliveryCodeCard';
import OrderProgress from '../../../components/order/OrderProgress';
import OrderTimeline from '../../../components/order/OrderTimeline';
import PaymentInfoCard from '../../../components/order/PaymentInfoCard';
import { slotLabel } from '../../../components/order/PickupSlots';
import PriceBreakdown from '../../../components/order/PriceBreakdown';
import RateStoreCard from '../../../components/order/RateStoreCard';
import StatusBadge, { shownStatus } from '../../../components/order/StatusBadge';
import { PENDING_PAYMENT, buildSteps, isActive, progressStages, useCancelOrder, useOrder, useReorder, useTracking } from '../../../hooks/useOrders';
import useExternalApps from '../../../hooks/useExternalApps';
import { useLanguage } from '../../../context/LanguageContext';
import { formatAddress } from '../../../utils/address';
import { errorMessage } from '../../../utils/errorMessage';
import { formatCurrency, formatDateTime } from '../../../utils/format';
import { colors, radius, spacing } from '../../../theme';

const CANCEL_REASONS = ['changedMind', 'orderedByMistake', 'tooLong'];

/** One-line explanation of where the order is, by status. */
export const statusHintKey = (o) => `track.hint.${o.fulfilment === 'pickup' && o.status === 'ready_for_pickup' ? (o.pickupVerifiedAt ? 'pickup_verified' : 'ready_for_pickup') : o.status}`;

export default function OrderDetailsScreen({ navigation, route }) {
  const { orderId } = route.params || {};
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const order = useOrder(orderId);
  const cancel = useCancelOrder();
  const reorder = useReorder();
  const { openDirections } = useExternalApps();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reasonKey, setReasonKey] = useState(null);
  const [other, setOther] = useState('');
  const o = order.data;
  const onTheWay = o?.fulfilment === 'delivery' && isActive(o.status) && o.status !== PENDING_PAYMENT;
  const eta = useTracking(onTheWay ? orderId : null).data?.etaMinutes;

  const goOrders = () => navigation.navigate('CustomerTabs', { screen: 'OrdersTab' });
  const back = () => (navigation.canGoBack() ? navigation.goBack() : goOrders());

  if (order.isLoading) {
    return (
      <Screen>
        <Header title={t('orders.order')} back onBack={back} />
        <Skeleton height={140} borderRadius={radius.lg} />
        <Skeleton height={220} borderRadius={radius.lg} style={styles.gapLg} />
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
  const unpaid = o.status === PENDING_PAYMENT;
  const active = isActive(o.status) && !unpaid;
  const over = !isActive(o.status);
  const paidOnline = o.payment?.status === 'paid';
  const reason = reasonKey === 'other' ? other.trim() : reasonKey ? t(`track.cancel.reasons.${reasonKey}`) : '';

  const doCancel = async () => {
    try {
      await cancel.mutateAsync({ orderId: o.id, reason });
      setCancelOpen(false);
      toast.show(t('track.cancel.done'), 'success');
    } catch (e) {
      setCancelOpen(false);
      toast.show(e?.code === 'CANNOT_CANCEL' ? t('track.cancel.tooLate') : errorMessage(e, t), 'error', 4000);
      order.refetch();
    }
  };

  const doReorder = async () => {
    try {
      const { storeId, unavailable, added } = await reorder.mutateAsync(o.id);
      const missing = unavailable.map((i) => [i.name, o.items.find((x) => x.productId === i.productId)?.unitLabel].filter(Boolean).join(' ')).join(', ');
      if (missing) toast.show(t('orders.reorder.missing', { items: missing }), 'info', 5000);
      else if (added.some((i) => i.reduced)) toast.show(t('orders.reorder.reduced'), 'info', 5000);
      navigation.navigate('ShopCart', { storeId });
    } catch (e) {
      const key = { NOTHING_AVAILABLE: 'orders.reorder.nothing', STORE_CLOSED: 'cart.storeClosed', STORE_UNAVAILABLE: 'orders.reorder.storeGone' }[e?.code];
      toast.show(key ? t(key) : errorMessage(e, t), key ? 'info' : 'error', 4000);
    }
  };

  return (
    <Screen padded={false}>
      <Header title={t('orders.orderNumber', { number: o.orderNumber })} back onBack={back} large={false} />
      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={order.isRefetching} onRefresh={order.refetch} tintColor={colors.primary} />}>
        <View style={styles.content}>
          <Card style={styles.hero}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppText variant="h2">{t(`order.status.${shownStatus(o.status, Boolean(o.pickupVerifiedAt))}`, { defaultValue: o.status })}</AppText>
                <AppText variant="bodySm" color={colors.textSecondary} style={styles.gapXs}>
                  {t(statusHintKey(o), {
                    store: o.store.name,
                    partner: o.delivery?.partnerName ?? '',
                    defaultValue: '',
                  })}
                </AppText>
              </View>
              <StatusBadge status={o.status} pickupVerified={Boolean(o.pickupVerifiedAt)} />
            </View>
            {eta != null ? (
              <View style={[styles.row, styles.gapMd]}>
                <Ionicons name="time-outline" size={18} color={colors.primary} />
                <AppText variant="h3">{t('track.arriving', { count: eta })}</AppText>
              </View>
            ) : null}
            {active && isPickup ? (
              <>
                {o.pickupSlot ? (
                  <View style={[styles.row, styles.gapMd]}>
                    <Ionicons name="time-outline" size={18} color={colors.primary} />
                    <AppText variant="h3">{t('pickup.at', { time: slotLabel(o.pickupSlot, t, lang) })}</AppText>
                  </View>
                ) : null}
                <OrderProgress stages={progressStages(o)} style={styles.gapMd} />
              </>
            ) : null}
            {unpaid ? <Button title={t('payment.complete')} icon="lock-closed-outline" onPress={() => navigation.navigate('Payment', { orderId: o.id })} style={styles.gapMd} testID="order-pay" /> : null}
            {active ? (
              <Button
                title={isPickup ? t('track.viewPickup') : t('track.track')}
                icon={isPickup ? 'storefront-outline' : 'navigate'}
                onPress={() => navigation.navigate('OrderTracking', { orderId: o.id })}
                style={styles.gapMd}
                testID="order-track"
              />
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
          {o.status === 'cancelled' && o.cancelReason ? (
            <InlineAlert
              tone="info"
              message={t(o.cancelledBy === 'admin' ? 'admin.order.cancelledByAdmin' : 'track.cancel.youCancelled', {
                reason: o.cancelReason,
              })}
              style={styles.gapMd}
            />
          ) : null}

          {['cancelled', 'expired'].includes(o.payment?.status) ? <InlineAlert tone="info" message={t('payment.neverPaid')} style={styles.gapMd} /> : null}
          {o.payment?.status === 'refund_pending' ? <InlineAlert tone="info" message={t('payment.refundNote', { amount: formatCurrency(o.total) })} style={styles.gapMd} /> : null}

          <View style={styles.gapMd}>
            <DeliveryCodeCard orderId={o.id} status={o.status} fulfilment={o.fulfilment} />
          </View>

          <SectionHeader title={t('shop.order.timeline')} />
          <Card>
            <OrderTimeline steps={buildSteps(o)} cancelled={['cancelled', 'rejected'].includes(o.status)} />
          </Card>

          <SectionHeader title={isPickup ? t('checkout.pickupFrom') : t('checkout.deliverTo')} />
          <Card>
            <View style={styles.row}>
              <Ionicons name={isPickup ? 'storefront-outline' : 'location-outline'} size={18} color={colors.primary} />
              <View style={styles.flex}>
                <AppText variant="bodyMedium">
                  {isPickup
                    ? o.store.name
                    : t(`address.types.${o.address?.type}`, {
                        defaultValue: '',
                      })}
                </AppText>
                <AppText variant="bodySm" color={colors.textSecondary}>
                  {isPickup ? o.pickup?.storeAddress : o.address ? formatAddress(o.address) : ''}
                </AppText>
              </View>
            </View>
            {isPickup && o.pickup?.instructions ? (
              <AppText variant="caption" color={colors.textSecondary} style={styles.gapSm}>
                {o.pickup.instructions}
              </AppText>
            ) : null}
            {isPickup && active && Number.isFinite(o.store.latitude) ? (
              <Button title={t('pickup.directionsTo')} icon="navigate" variant="secondary" size="sm" fullWidth={false} onPress={() => openDirections(o.store)} style={styles.gapMd} testID="order-directions" />
            ) : null}
            {o.delivery?.partnerName ? (
              <View style={[styles.row, styles.gapSm]}>
                <Ionicons name="bicycle-outline" size={18} color={colors.primary} />
                <AppText variant="bodySm" style={styles.flex}>
                  {t('track.partnerIs', { name: o.delivery.partnerName })}
                </AppText>
              </View>
            ) : null}
            {o.instructions ? (
              <AppText variant="caption" color={colors.textSecondary} style={styles.gapSm}>
                {t('orders.yourNote', { note: o.instructions })}
              </AppText>
            ) : null}
          </Card>

          <SectionHeader title={t('cart.items', { count: o.itemCount })} />
          <Card padded={false} style={styles.items}>
            {o.items.map((item) => (
              <CartItemRow key={item.productId} item={item} />
            ))}
          </Card>

          <SectionHeader title={t('checkout.bill')} />
          <Card>
            <PriceBreakdown lines={o.priceLines} total={o.total} />
            <AppText variant="caption" color={colors.textMuted} style={styles.gapSm}>
              {t('track.placedAt', {
                time: formatDateTime(o.placedAt, lang),
                store: o.store.name,
              })}
            </AppText>
          </Card>

          <SectionHeader title={t('checkout.payment')} />
          <PaymentInfoCard order={o} />

          <RateStoreCard order={o} style={styles.gapLg} />

          {over ? (
            <View style={styles.after}>
              <Button title={t('orders.reorder.cta')} icon="refresh" onPress={doReorder} loading={reorder.isPending} testID="order-reorder" />
              <Button title={t('orders.getHelp')} variant="outline" icon="help-circle-outline" onPress={() => navigation.navigate('Help', { orderId: o.id, orderNumber: o.orderNumber, storeName: o.store.name })} testID="order-help" />
            </View>
          ) : null}

          {o.canCancel && o.status === 'placed' ? (
            <Button title={t('track.cancel.cta')} variant="ghost" icon="close-circle-outline" onPress={() => setCancelOpen(true)} style={styles.gapLg} testID="order-cancel" />
          ) : null}
        </View>
      </ScrollView>

      <BottomSheet
        visible={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t('track.cancel.title')}
        footer={<Button title={t('track.cancel.confirm')} variant="danger" disabled={reason.length < 3} loading={cancel.isPending} onPress={doCancel} testID="cancel-confirm" />}
      >
        <AppText variant="bodySm" color={colors.textSecondary}>
          {t(paidOnline ? 'track.cancel.bodyPaid' : 'track.cancel.body', { amount: formatCurrency(o.total) })}
        </AppText>
        <View style={styles.reasons}>
          {[...CANCEL_REASONS, 'other'].map((k) => (
            <Chip key={k} label={t(`track.cancel.reasons.${k}`)} selected={reasonKey === k} onPress={() => setReasonKey(k)} testID={`cancel-reason-${k}`} />
          ))}
        </View>
        {reasonKey === 'other' ? <Input value={other} onChangeText={setOther} placeholder={t('track.cancel.placeholder')} maxLength={200} /> : null}
      </BottomSheet>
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
  scroll: { paddingBottom: spacing.xxxl },
  hero: { marginTop: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  items: { paddingHorizontal: spacing.md },
  gapXs: { marginTop: spacing.xs },
  gapSm: { marginTop: spacing.sm },
  gapMd: { marginTop: spacing.md },
  gapLg: { marginTop: spacing.lg },
  after: { gap: spacing.md, marginTop: spacing.xl },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginVertical: spacing.lg,
  },
});

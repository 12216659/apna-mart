// Order details (F9): live status (refreshes while active), "Track order", the delivery code once a
// partner is assigned, status timeline, store / address / pickup, items, bill, payment, and
// "Cancel order" while the store hasn't accepted yet. params: { orderId }
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, BottomSheet, Button, Card, Chip, EmptyState, ErrorState, Header, InlineAlert, Input, Screen, SectionHeader, Skeleton, useToast } from '../../../components/common';
import CartItemRow from '../../../components/order/CartItemRow';
import DeliveryCodeCard from '../../../components/order/DeliveryCodeCard';
import OrderTimeline from '../../../components/order/OrderTimeline';
import PriceBreakdown from '../../../components/order/PriceBreakdown';
import StatusBadge, { shownStatus } from '../../../components/order/StatusBadge';
import { buildSteps, isActive, useCancelOrder, useOrder } from '../../../hooks/useOrders';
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
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reasonKey, setReasonKey] = useState(null);
  const [other, setOther] = useState('');
  const o = order.data;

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
  const active = isActive(o.status);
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
              message={t('track.cancel.youCancelled', {
                reason: o.cancelReason,
              })}
              style={styles.gapMd}
            />
          ) : null}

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
            <View style={[styles.row, styles.gapMd]}>
              <Chip
                label={`${o.payment?.label} · ${o.payment?.status === 'paid' ? t('track.paid') : t('track.toPay')}`}
                icon="cash-outline"
                tone={o.payment?.status === 'paid' ? 'primary' : 'accent'}
              />
            </View>
            <AppText variant="caption" color={colors.textMuted} style={styles.gapSm}>
              {t('track.placedAt', {
                time: formatDateTime(o.placedAt, lang),
                store: o.store.name,
              })}
            </AppText>
          </Card>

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
          {t('track.cancel.body', { amount: formatCurrency(o.total) })}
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
  pad: { paddingHorizontal: spacing.screen },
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
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginVertical: spacing.lg,
  },
});

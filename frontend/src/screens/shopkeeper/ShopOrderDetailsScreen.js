// Shop order details (F7): customer, delivery/pickup, note, items, bill, COD amount and ONLY the
// actions the backend lists in `allowedActions`. Reject needs a reason (sent to the customer).
// params: { orderId }
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, BottomSheet, Button, Card, Chip, EmptyState, ErrorState, Header, Input, InlineAlert, Screen, SectionHeader, Skeleton, useToast } from '../../components/common';
import CartItemRow from '../../components/order/CartItemRow';
import PriceBreakdown from '../../components/order/PriceBreakdown';
import StatusBadge, { statusLabel } from '../../components/order/StatusBadge';
import { useShopMutations, useShopOrder } from '../../hooks/useShop';
import { useLanguage } from '../../context/LanguageContext';
import { formatAddress } from '../../utils/address';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { colors, radius, shadows, spacing } from '../../theme';

const REJECT_REASONS = ['outOfStock', 'closingSoon', 'tooBusy'];
// Primary (forward) action first; "reject" is always the secondary, destructive one.
const ORDER = ['accept', 'start_preparing', 'mark_ready', 'mark_collected'];

export function primaryAction(allowed = []) {
  return ORDER.find((a) => allowed.includes(a)) ?? null;
}

// Delivery orders the partner has collected (the shop's "Collected"); only the partner's OTP check delivers them.
const COLLECTED = ['picked_up', 'out_for_delivery'];

export default function ShopOrderDetailsScreen({ navigation, route }) {
  const { orderId } = route.params || {};
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const order = useShopOrder(orderId);
  const { orderAction } = useShopMutations();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reasonKey, setReasonKey] = useState(null);
  const [otherReason, setOtherReason] = useState('');
  const [actionError, setActionError] = useState('');
  const o = order.data;

  const run = async (action, reason) => {
    setActionError('');
    try {
      await orderAction.mutateAsync({ id: orderId, action, reason });
      toast.show(t(`shop.order.done.${action}`), 'success');
      setRejectOpen(false);
    } catch (e) {
      if (e?.code === 'INVALID_TRANSITION') {
        setActionError(t('shop.order.changed'));
        setRejectOpen(false);
      } else setActionError(errorMessage(e, t));
    }
  };

  if (order.isLoading) {
    return (
      <Screen>
        <Header title={t('shop.order.title')} back />
        <Skeleton height={120} borderRadius={radius.lg} />
        <Skeleton height={200} borderRadius={radius.lg} style={styles.gapLg} />
      </Screen>
    );
  }
  if (order.error || !o) {
    return (
      <Screen>
        <Header title={t('shop.order.title')} back />
        {order.error?.code === 'NOT_FOUND' ? <EmptyState icon="receipt-outline" title={t('orders.notFound')} body="" /> : <ErrorState error={order.error} onRetry={order.refetch} />}
      </Screen>
    );
  }

  const isPickup = o.fulfilment === 'pickup';
  const primary = primaryAction(o.allowedActions);
  const canReject = o.allowedActions.includes('reject');
  const rejectReason = reasonKey === 'other' ? otherReason.trim() : reasonKey ? t(`shop.order.reasons.${reasonKey}`) : '';
  const hasActions = Boolean(primary || canReject);

  return (
    <Screen padded={false}>
      <Header title={t('orders.orderNumber', { number: o.orderNumber })} back />
      <ScrollView contentContainerStyle={[styles.scroll, hasActions && styles.scrollWithBar]}>
        <View style={styles.content}>
          <Card elevated>
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppText variant="h3">{o.customer.name}</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {[o.customer.phoneMasked, formatDateTime(o.placedAt, lang)].filter(Boolean).join(' · ')}
                </AppText>
              </View>
              <StatusBadge status={o.status} audience="shop" />
            </View>
            <View style={[styles.row, styles.gapMd]}>
              <Chip label={t(`shop.fulfilment.${o.fulfilment}`)} icon={isPickup ? 'storefront-outline' : 'bicycle-outline'} tone="primary" />
              <Chip label={`${o.payment.label} · ${formatCurrency(o.payment.amountDue ?? o.total)}`} icon="cash-outline" tone={o.payment.status === 'paid' ? 'primary' : 'accent'} />
            </View>
          </Card>

          {o.status === 'rejected' && o.rejectReason ? <InlineAlert tone="danger" message={t('shop.order.rejectedWith', { reason: o.rejectReason })} style={styles.gapMd} /> : null}
          {o.status === 'ready' ? <InlineAlert tone="info" message={t('shop.order.waitingPartner')} style={styles.gapMd} /> : null}
          {o.delivery?.partnerName ? (
            <InlineAlert
              tone="info"
              message={
                COLLECTED.includes(o.status)
                  ? t('shop.order.collectedBy', { name: o.delivery.partnerName })
                  : o.status === 'delivered'
                    ? t('shop.order.deliveredBy', { name: o.delivery.partnerName })
                    : t('shop.order.partner', { name: o.delivery.partnerName })
              }
              style={styles.gapMd}
              testID="shop-order-partner"
            />
          ) : null}
          {o.status === 'ready_for_pickup' ? <InlineAlert tone="info" message={t('shop.order.waitingCustomer')} style={styles.gapMd} /> : null}

          {!isPickup && o.address ? (
            <>
              <SectionHeader title={t('shop.order.deliverTo')} />
              <Card>
                <View style={styles.row}>
                  <Ionicons name="location-outline" size={18} color={colors.primary} />
                  <AppText variant="bodySm" style={styles.flex}>
                    {formatAddress(o.address)}
                  </AppText>
                </View>
              </Card>
            </>
          ) : null}

          {o.instructions ? (
            <>
              <SectionHeader title={t('shop.order.customerNote')} />
              <Card>
                <AppText variant="bodySm">{o.instructions}</AppText>
              </Card>
            </>
          ) : null}

          <SectionHeader title={t('cart.items', { count: o.itemCount })} />
          {o.items.map((item) => (
            <CartItemRow key={item.productId} item={item} />
          ))}

          <SectionHeader title={t('checkout.bill')} />
          <Card>
            <PriceBreakdown lines={o.priceLines} total={o.total} totalLabel={o.payment.status === 'paid' ? t('shop.order.paid') : t('shop.order.toCollect')} />
          </Card>

          <SectionHeader title={t('shop.order.timeline')} />
          <Card>
            {o.statusHistory.map((h, i) => (
              <View key={`${h.status}-${i}`} style={[styles.row, i > 0 && styles.gapSm]}>
                <Ionicons name="ellipse" size={8} color={colors.primary} />
                <AppText variant="bodySm" style={styles.flex}>
                  {statusLabel(t, h.status, 'shop')}
                </AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {formatDateTime(h.at, lang)}
                </AppText>
              </View>
            ))}
          </Card>

          {actionError ? <InlineAlert tone="danger" message={actionError} style={styles.gapMd} /> : null}
        </View>
      </ScrollView>

      {hasActions ? (
        <SafeAreaView edges={['bottom']} style={styles.barWrap}>
          <View style={[styles.bar, shadows.raised]}>
            {canReject ? (
              <Button
                title={t('shop.order.reject')}
                variant="secondary"
                fullWidth={false}
                onPress={() => setRejectOpen(true)}
                disabled={orderAction.isPending}
                style={styles.flex}
                testID="order-reject"
              />
            ) : null}
            {primary ? (
              <Button
                title={t(`shop.order.actions.${primary}`)}
                fullWidth={false}
                loading={orderAction.isPending && orderAction.variables?.action === primary}
                disabled={orderAction.isPending}
                onPress={() => run(primary)}
                style={styles.flex2}
                testID={`order-${primary}`}
              />
            ) : null}
          </View>
        </SafeAreaView>
      ) : null}

      <BottomSheet
        visible={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title={t('shop.order.rejectTitle')}
        footer={
          <Button
            title={t('shop.order.reject')}
            variant="danger"
            disabled={rejectReason.length < 3}
            loading={orderAction.isPending}
            onPress={() => run('reject', rejectReason)}
            testID="reject-confirm"
          />
        }
      >
        <AppText variant="bodySm" color={colors.textSecondary}>
          {t('shop.order.rejectBody')}
        </AppText>
        <View style={styles.reasons}>
          {[...REJECT_REASONS, 'other'].map((k) => (
            <Chip key={k} label={t(`shop.order.reasons.${k}`)} selected={reasonKey === k} onPress={() => setReasonKey(k)} testID={`reason-${k}`} />
          ))}
        </View>
        {reasonKey === 'other' ? <Input value={otherReason} onChangeText={setOtherReason} placeholder={t('shop.order.reasonPlaceholder')} maxLength={200} multiline testID="reason-other" /> : null}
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
  scrollWithBar: { paddingBottom: 130 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  flex: { flex: 1 },
  flex2: { flex: 2 },
  gapSm: { marginTop: spacing.sm },
  gapMd: { marginTop: spacing.md },
  gapLg: { marginTop: spacing.lg },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginVertical: spacing.lg,
  },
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
    gap: spacing.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
});

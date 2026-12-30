// Online payment of a prepaid order (params: { orderId, returned? }; returned: the gateway just sent the customer back). The app never decides that something was
// paid: it shows the backend's payment status and moves on when the backend has verified it.
// The customer pays on the gateway's own page (PhonePe) while this screen waits for the result. In development
// builds the mock backend offers two clearly labelled test results instead; nothing is charged.
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, EmptyState, ErrorState, Header, InlineAlert, Screen, SectionHeader, Skeleton, useToast } from '../../../components/common';
import env from '../../../config/env';
import { useCart } from '../../../context/CartContext';
import useCountdown, { formatSeconds } from '../../../hooks/useCountdown';
import { PENDING_PAYMENT, usePayment, usePaymentActions } from '../../../hooks/useOrders';
import { errorMessage } from '../../../utils/errorMessage';
import { formatCurrency } from '../../../utils/format';
import { preparePaymentPage } from '../../../utils/openPaymentPage';
import { colors, radius, spacing } from '../../../theme';

const CONFIRM_MS = 15_000; // after this, someone who came back without paying can pay again

/** Re-mounted (key) with every answer from the backend, so it always counts from the server's value. */
function TimeLeft({ seconds }) {
  const { t } = useTranslation();
  const { remaining } = useCountdown(seconds);
  return (
    <AppText variant="bodySm" color={colors.textSecondary}>
      {t('payment.timeLeft', { time: formatSeconds(remaining) })}
    </AppText>
  );
}

export default function PaymentScreen({ navigation, route }) {
  const { orderId, returned } = route.params || {};
  const { t } = useTranslation();
  const toast = useToast();
  const q = usePayment(orderId);
  const { start, cancel, retry, testResult } = usePaymentActions(orderId);
  const p = q.data;
  const paid = p?.status === 'paid';
  const over = Boolean(p) && !paid && p.orderStatus !== PENDING_PAYMENT;
  const [confirming, setConfirming] = useState(Boolean(returned));
  const { refresh: refreshCart } = useCart();

  useEffect(() => {
    if (paid) navigation.reset({ index: 1, routes: [{ name: 'CustomerTabs' }, { name: 'OrderConfirmation', params: { orderId, justPlaced: true, paidNow: true } }] });
  }, [paid, navigation, orderId]);

  useEffect(() => {
    if (over) refreshCart().catch(() => {}); // cancelled or out of time: the items are back in the cart
  }, [over, refreshCart]);

  useEffect(() => {
    if (!returned) return undefined;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [returned]);

  const goOrders = () => navigation.navigate('CustomerTabs', { screen: 'OrdersTab' });
  const busy = start.isPending || cancel.isPending || retry.isPending || testResult.isPending;

  const run = async (mutation, arg) => {
    try {
      await mutation.mutateAsync(arg);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error', 4000);
      q.refetch();
    }
  };

  const openGateway = async () => {
    const page = preparePaymentPage(); // before any waiting
    let url;
    try {
      url = (await start.mutateAsync()).checkoutUrl;
    } catch (e) {
      page.cancel();
      toast.show(errorMessage(e, t), 'error', 4000);
      q.refetch();
      return;
    }
    if (!url) {
      page.cancel(); // closed or paid meanwhile: the screen already shows it
      return;
    }
    try {
      await page.open(url);
    } catch {
      toast.show(t('payment.openFailed'), 'error');
    }
  };

  if (confirming && !q.error && (!p || paid || (p.orderStatus === PENDING_PAYMENT && p.status === 'pending'))) {
    return (
      <Screen>
        <View style={styles.confirming} accessible accessibilityLiveRegion="polite" testID="payment-confirming">
          <ActivityIndicator size="large" color={colors.primary} />
          <AppText variant="h2" align="center">
            {t('payment.confirming')}
          </AppText>
          <AppText variant="body" color={colors.textSecondary} align="center">
            {t('payment.confirmingBody')}
          </AppText>
        </View>
      </Screen>
    );
  }
  if (q.isLoading || paid) {
    return (
      <Screen>
        <Header title={t('payment.title')} />
        <Skeleton height={160} borderRadius={radius.xl} />
        <Skeleton height={120} borderRadius={radius.lg} style={styles.gapLg} />
      </Screen>
    );
  }
  if (!p) {
    return (
      <Screen>
        <Header title={t('payment.title')} back onBack={goOrders} />
        {q.error?.code === 'NOT_FOUND' ? <EmptyState icon="receipt-outline" title={t('orders.notFound')} body="" actionLabel={t('orders.myOrders')} onAction={goOrders} /> : <ErrorState error={q.error} onRetry={q.refetch} />}
      </Screen>
    );
  }

  const method = t(`payment.method.${p.method}`, { defaultValue: p.label });
  const open = p.orderStatus === PENDING_PAYMENT;
  const failed = open && p.status === 'failed';
  const waiting = open && !failed;

  return (
    <Screen scroll>
      <Header title={t('payment.title')} subtitle={p.storeName} back onBack={goOrders} />

      <Card elevated style={styles.amount}>
        <View style={[styles.badge, !waiting && styles.badgeOff]}>
          <Ionicons name={waiting ? 'lock-closed' : 'close'} size={26} color={waiting ? colors.primary : colors.danger} />
        </View>
        <AppText variant="caption" color={colors.textSecondary}>
          {t('orders.orderNumber', { number: p.orderNumber })}
        </AppText>
        <AppText variant="display">{formatCurrency(p.amount)}</AppText>
        <AppText variant="h3" accessibilityLiveRegion="polite" align="center">
          {t(`payment.state.${open ? p.status : p.status === 'expired' ? 'expired' : 'cancelled'}`, { method })}
        </AppText>
        {open ? <TimeLeft key={q.dataUpdatedAt} seconds={p.secondsLeft} /> : null}
      </Card>

      {open && p.gateway && p.sandbox ? <InlineAlert tone="warning" message={t('payment.sandbox')} style={styles.gapLg} /> : null}
      {waiting && p.gateway ? <Button title={t('payment.openPage', { method })} iconRight="open-outline" onPress={openGateway} loading={start.isPending} disabled={busy} style={styles.gapLg} testID="payment-open" /> : null}

      {waiting && !p.gateway && env.useDevMocks && p.testMode ? (
        <>
          <SectionHeader title={t('payment.test.title')} />
          <InlineAlert tone="warning" message={t('payment.test.body')} />
          <Button title={t('payment.test.success')} onPress={() => run(testResult, 'success')} loading={testResult.isPending} disabled={busy} testID="payment-test-success" />
          <Button title={t('payment.test.failure')} variant="outline" onPress={() => run(testResult, 'failure')} disabled={busy} style={styles.gapMd} testID="payment-test-failure" />
        </>
      ) : null}
      {waiting && !p.gateway && !(env.useDevMocks && p.testMode) ? <InlineAlert tone="warning" message={t('payment.notConnected')} style={styles.gapLg} /> : null}

      {failed ? (
        <>
          <InlineAlert message={t('payment.failedBody')} style={styles.gapLg} />
          <Button title={t('payment.retry')} icon="refresh" onPress={() => (p.gateway ? openGateway() : run(retry))} loading={retry.isPending || start.isPending} disabled={busy} testID="payment-retry" />
        </>
      ) : null}

      {open ? (
        <>
          <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.gapLg}>
            {t('payment.notSentYet', { store: p.storeName })}
          </AppText>
          <Button title={t('payment.cancel')} variant="ghost" onPress={() => run(cancel)} loading={cancel.isPending} disabled={busy} style={styles.gapSm} testID="payment-cancel" />
        </>
      ) : (
        <>
          {p.status === 'refund_pending' ? <InlineAlert tone="warning" message={t('payment.refundNote', { amount: formatCurrency(p.amount) })} style={styles.gapLg} /> : null}
          <InlineAlert tone="info" message={t('payment.backInCart', { store: p.storeName })} style={styles.gapLg} />
          <Button title={t('payment.toCart')} onPress={() => navigation.replace('ShopCart', { storeId: p.storeId })} testID="payment-to-cart" />
          <Button title={t('orders.viewMyOrders')} variant="ghost" onPress={goOrders} style={styles.gapSm} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  confirming: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  amount: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xxl },
  badge: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  badgeOff: { backgroundColor: colors.dangerTint },
  gapSm: { marginTop: spacing.sm },
  gapMd: { marginTop: spacing.md },
  gapLg: { marginTop: spacing.lg },
});

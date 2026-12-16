// How an order is (or was) paid, with the ids a customer needs when asking for help.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Card from '../common/Card';
import { colors, spacing } from '../../theme';

function Row({ label, value, selectable }) {
  if (!value) return null;
  return (
    <View style={styles.row}>
      <AppText variant="bodySm" color={colors.textSecondary}>
        {label}
      </AppText>
      <AppText variant="bodySm" weight="semibold" align="right" selectable={selectable} style={styles.value}>
        {value}
      </AppText>
    </View>
  );
}

const STATUS_KEYS = ['paid', 'pending', 'failed', 'cancelled', 'expired', 'refund_pending', 'refunded'];

/** Translated payment status of an order ("Paid", "Pay on delivery", "Refund requested"…). */
export function paymentStatusText(payment, t) {
  if (!payment) return '';
  if (payment.method === 'cod' && payment.status === 'pending') return t('payment.status.onDelivery');
  return STATUS_KEYS.includes(payment.status) ? t(`payment.status.${payment.status}`) : payment.status;
}

export default function PaymentInfoCard({ order, style }) {
  const { t } = useTranslation();
  const p = order.payment;
  return (
    <Card style={style} testID="order-payment">
      <Row label={t('payment.mode')} value={p ? t(`payment.method.${p.method}`, { defaultValue: p.label }) : null} />
      <Row label={t('payment.statusLabel')} value={paymentStatusText(p, t)} />
      <Row label={t('payment.id')} value={p?.reference} selectable />
      <Row label={t('payment.orderId')} value={`#${order.orderNumber}`} selectable />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.xs },
  value: { flex: 1 },
});

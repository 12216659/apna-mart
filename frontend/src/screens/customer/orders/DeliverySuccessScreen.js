// "Order Delivered Successfully!" (F9) – shown when tracking sees the backend mark the order
// delivered. Amounts are re-read from the backend. params: { orderId }
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Screen, Skeleton } from '../../../components/common';
import { useOrder } from '../../../hooks/useOrders';
import { formatCurrency } from '../../../utils/format';
import { colors, radius, spacing } from '../../../theme';

export default function DeliverySuccessScreen({ navigation, route }) {
  const { orderId } = route.params || {};
  const { t } = useTranslation();
  const order = useOrder(orderId);
  const o = order.data;

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.center} accessible accessibilityRole="header" accessibilityLabel={t('track.success.title')}>
        <View style={styles.ring}>
          <View style={styles.tick}>
            <Ionicons name="checkmark" size={52} color={colors.textOnPrimary} />
          </View>
        </View>
        <AppText variant="h1" align="center">
          {t('track.success.title')}
        </AppText>
        <AppText variant="body" color={colors.textSecondary} align="center" style={styles.body}>
          {o ? t('track.success.body', { store: o.store.name, partner: o.delivery?.partnerName ?? '' }) : ' '}
        </AppText>
        {o ? (
          <Card style={styles.card}>
            <View style={styles.row}>
              <AppText variant="body" color={colors.textSecondary} style={styles.flex}>
                {t('orders.orderNumber', { number: o.orderNumber })}
              </AppText>
              <AppText variant="h3">{formatCurrency(o.total)}</AppText>
            </View>
            <AppText variant="caption" color={colors.textMuted} style={styles.gap}>
              {o.payment?.status === 'paid' ? t('track.success.paid', { method: o.payment.label }) : o.payment?.label}
            </AppText>
          </Card>
        ) : (
          <Skeleton height={72} borderRadius={radius.lg} style={styles.card} />
        )}
      </View>
      <View style={styles.actions}>
        <Button title={t('orders.continueShopping')} onPress={() => navigation.navigate('CustomerTabs', { screen: 'HomeTab' })} testID="success-home" />
        <Button title={t('track.viewDetails')} variant="ghost" onPress={() => navigation.replace('OrderDetails', { orderId })} testID="success-details" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 120, height: 120, borderRadius: 60, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl },
  tick: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  body: { marginTop: spacing.sm, maxWidth: 320 },
  card: { marginTop: spacing.xl, alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  gap: { marginTop: spacing.xs },
  actions: { gap: spacing.sm, marginBottom: spacing.lg },
});

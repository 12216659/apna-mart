// Delivery completed (F8): confirmation after the backend verified the customer's code.
// params: { orderId, earning, cash } – values from the backend's deliver response.
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Screen } from '../../components/common';
import { formatCurrency } from '../../utils/format';
import { colors, spacing } from '../../theme';

export default function CompletionResultScreen({ navigation, route }) {
  const { earning = 0, cash = 0 } = route.params || {};
  const { t } = useTranslation();
  const done = () => navigation.navigate('DeliveryTabs', { screen: 'DeliveryDashboard' });

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.center} accessible accessibilityRole="header" accessibilityLabel={t('rider.done.title')}>
        <View style={styles.tick}>
          <Ionicons name="checkmark" size={48} color={colors.textOnPrimary} />
        </View>
        <AppText variant="h1" align="center">
          {t('rider.done.title')}
        </AppText>
        <AppText variant="body" color={colors.textSecondary} align="center" style={styles.body}>
          {t('rider.done.body')}
        </AppText>
        <Card elevated style={styles.card}>
          <View style={styles.row}>
            <AppText variant="body" color={colors.textSecondary} style={styles.flex}>
              {t('rider.done.earned')}
            </AppText>
            <AppText variant="h2" color={colors.primaryDark}>
              {formatCurrency(earning)}
            </AppText>
          </View>
          {cash > 0 ? (
            <View style={[styles.row, styles.gap]}>
              <AppText variant="body" color={colors.textSecondary} style={styles.flex}>
                {t('rider.done.cash')}
              </AppText>
              <AppText variant="h3">{formatCurrency(cash)}</AppText>
            </View>
          ) : null}
        </Card>
      </View>
      <Button title={t('rider.done.next')} onPress={done} style={styles.button} testID="rider-done" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tick: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl },
  body: { marginTop: spacing.sm, maxWidth: 320 },
  card: { marginTop: spacing.xl, alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  gap: { marginTop: spacing.sm },
  button: { marginBottom: spacing.lg },
});

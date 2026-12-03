import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Skeleton from '../common/Skeleton';
import { useDeliveryCode } from '../../hooks/useOrders';
import { colors, radius, spacing } from '../../theme';

/**
 * The customer's 4-digit delivery code (F9), shown only while a partner is on the job. The customer
 * reads it to the partner at the door; the backend verifies it. `large` = full-screen variant.
 */
export default function DeliveryCodeCard({ orderId, status, large = false, testID = 'delivery-code' }) {
  const { t } = useTranslation();
  const code = useDeliveryCode(orderId, status);
  if (!['assigned', 'picked_up', 'out_for_delivery'].includes(status)) return null;
  const digits = String(code.data?.code || '').split('');
  return (
    <View style={[styles.card, large && styles.large]} testID={testID}>
      <View style={styles.head}>
        <Ionicons name="shield-checkmark" size={18} color={colors.primary} />
        <AppText variant="label" color={colors.primaryDark} style={styles.flex}>
          {t('track.code.title')}
        </AppText>
      </View>
      {code.isLoading ? (
        <Skeleton height={large ? 72 : 48} borderRadius={radius.md} style={styles.gap} />
      ) : code.error ? (
        <AppText variant="bodySm" color={colors.textSecondary} style={styles.gap}>
          {t('track.code.unavailable')}
        </AppText>
      ) : (
        <View style={styles.digits} accessible accessibilityLabel={t('track.code.a11y', { code: digits.join(' ') })}>
          {digits.map((d, i) => (
            <View key={`${d}-${i}`} style={[styles.digit, large && styles.digitLarge]}>
              <AppText variant={large ? 'display' : 'h1'} color={colors.textPrimary}>
                {d}
              </AppText>
            </View>
          ))}
        </View>
      )}
      <AppText variant="caption" color={colors.textSecondary} style={styles.gap}>
        {t('track.code.hint')}
      </AppText>
      {code.data?.attemptsLeft != null && code.data.attemptsLeft < 5 ? (
        <AppText variant="caption" color={colors.danger} style={styles.gapXs}>
          {t('track.code.triesLeft', { count: code.data.attemptsLeft })}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.primaryTint, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.primarySoft },
  large: { padding: spacing.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  digits: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  digit: { width: 48, height: 56, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.primarySoft },
  digitLarge: { width: 64, height: 76 },
  gap: { marginTop: spacing.md },
  gapXs: { marginTop: spacing.xs },
});

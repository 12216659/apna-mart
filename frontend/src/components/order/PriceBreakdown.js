import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Divider from '../common/Divider';
import { formatCurrency } from '../../utils/format';
import { colors, spacing } from '../../theme';

/**
 * Renders the backend's price summary verbatim – no arithmetic here.
 * `lines`: [{ key, label?, amount, negative? }] ; `total`: number from backend.
 */
export default function PriceBreakdown({ lines = [], total, totalLabel }) {
  const { t } = useTranslation();
  return (
    <View>
      {lines.map((line) => (
        <View key={line.key} style={styles.row}>
          <AppText variant="body" color={colors.textSecondary} style={styles.flex}>
            {line.label || t(`order.${line.key}`, { defaultValue: line.key })}
          </AppText>
          <AppText variant="bodyMedium" color={line.negative ? colors.primary : colors.textPrimary}>
            {line.negative ? '− ' : ''}
            {formatCurrency(Math.abs(Number(line.amount)))}
          </AppText>
        </View>
      ))}
      <Divider />
      <View style={styles.row}>
        <AppText variant="h3" style={styles.flex}>
          {totalLabel || t('order.total')}
        </AppText>
        <AppText variant="h2">{formatCurrency(total)}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs },
  flex: { flex: 1 },
});

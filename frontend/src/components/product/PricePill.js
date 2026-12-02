import { StyleSheet, View } from 'react-native';

import AppText from '../common/AppText';
import { formatCurrency } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

/** Light-green price pill from the reference Details screen. Shows MRP struck through if given. */
export default function PricePill({ price, mrp, size = 'md' }) {
  const showMrp = mrp != null && Number(mrp) > Number(price);
  return (
    <View style={styles.row}>
      {showMrp ? (
        <AppText variant="bodySm" color={colors.textSecondary} style={styles.mrp}>
          {formatCurrency(mrp)}
        </AppText>
      ) : null}
      <View style={[styles.pill, size === 'sm' && styles.sm]}>
        <AppText variant={size === 'sm' ? 'label' : 'h3'} color={colors.primaryDark}>
          {formatCurrency(price)}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  mrp: { textDecorationLine: 'line-through', marginRight: spacing.sm },
  pill: { backgroundColor: colors.primaryTint, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  sm: { paddingHorizontal: spacing.sm, paddingVertical: 2 },
});

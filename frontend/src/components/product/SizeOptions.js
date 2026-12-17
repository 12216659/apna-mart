import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { formatCurrency } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

/** Size buttons on the product page. A sold-out size can still be opened to see it, but says so. */
export default function SizeOptions({ sizes, value, onChange }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('product.chooseSize')}>
      {sizes.map((s) => {
        const selected = s.productId === value;
        const out = s.stockStatus === 'out_of_stock';
        const note = out ? t('product.outOfStock') : formatCurrency(s.price);
        return (
          <Pressable
            key={s.id}
            onPress={() => onChange(s)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${s.unitLabel}, ${note}`}
            style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}
            testID={`size-${s.productId}`}
          >
            <AppText variant="label" color={out ? colors.textMuted : colors.textPrimary}>
              {s.unitLabel}
            </AppText>
            <AppText variant="caption" color={out ? colors.danger : colors.textSecondary}>
              {note}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: { minWidth: 84, minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  pressed: { opacity: 0.8 },
});

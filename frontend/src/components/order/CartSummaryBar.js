import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { formatCurrency } from '../../utils/format';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * Floating cart bar (identity v2, quick-commerce pattern): a teal bar that stays above the tab
 * bar on shopping screens – item count + backend subtotal on the left, "View cart ›" on the right.
 * `storeName` (optional) reminds the shopper which store the cart belongs to.
 */
export default function CartSummaryBar({ itemCount, subtotal, storeName, onPress, testID = 'cart-bar' }) {
  const { t } = useTranslation();
  if (!itemCount) return null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t('common.items', { count: itemCount })}, ${formatCurrency(subtotal)}. ${t('cart.viewCart')}`}
      testID={testID}
      style={({ pressed }) => [styles.bar, shadows.raised, pressed && styles.pressed]}
    >
      <View style={styles.bag}>
        <Ionicons name="bag-handle" size={20} color={colors.primary} />
      </View>
      <View style={styles.info}>
        <AppText variant="label" color={colors.textOnPrimary}>
          {`${t('common.items', { count: itemCount })} · ${formatCurrency(subtotal)}`}
        </AppText>
        {storeName ? (
          <AppText variant="caption" color={colors.onPrimaryMuted} numberOfLines={1}>
            {storeName}
          </AppText>
        ) : null}
      </View>
      <AppText variant="button" color={colors.textOnPrimary}>
        {t('cart.viewCart')}
      </AppText>
      <Ionicons name="chevron-forward" size={18} color={colors.textOnPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    minHeight: 56,
    maxWidth: 560,
    alignSelf: 'stretch',
  },
  pressed: { backgroundColor: colors.primaryDark },
  bag: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1 },
});

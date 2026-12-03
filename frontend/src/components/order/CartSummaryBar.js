import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { formatCurrency } from '../../utils/format';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * Fixed bar above the tab bar on the store page (styled after the reference "Buy Now" bar):
 * item count + backend subtotal on the left, green "View Cart" pill on the right.
 */
export default function CartSummaryBar({ itemCount, subtotal, onPress }) {
  const { t } = useTranslation();
  if (!itemCount) return null;
  return (
    <View style={[styles.bar, shadows.raised]}>
      <View style={styles.info}>
        <AppText variant="label" color={colors.textSecondary}>
          {t('common.items', { count: itemCount })}
        </AppText>
        <AppText variant="h2">{formatCurrency(subtotal)}</AppText>
      </View>
      <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.cta, pressed && { backgroundColor: colors.primaryDark }]}>
        <AppText variant="button" color={colors.textOnPrimary}>
          {t('cart.viewCart')}
        </AppText>
        <Ionicons name="cart-outline" size={18} color={colors.textOnPrimary} style={styles.icon} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingLeft: spacing.xl,
    padding: spacing.xs + 2,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    maxWidth: 560,
    alignSelf: 'stretch',
  },
  info: { flex: 1 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    height: 48,
  },
  icon: { marginLeft: spacing.sm },
});

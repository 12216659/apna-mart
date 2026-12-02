import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { useCart } from '../../context/CartContext';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * Header cart pill with live count from CartContext (synced everywhere).
 * `onDark` = white pill on the green Home header; default = green pill on white headers.
 */
export default function CartButton({ onPress, onDark = false, testID }) {
  const { t } = useTranslation();
  const { itemCount } = useCart();
  const bg = onDark ? colors.surface : colors.primary;
  const fg = onDark ? colors.textPrimary : colors.textOnPrimary;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('cart.cartWithCount', { count: itemCount })}
      hitSlop={4}
      style={({ pressed }) => [styles.pill, onDark && shadows.soft, { backgroundColor: bg, opacity: pressed ? 0.8 : 1 }]}
    >
      <Ionicons name="cart-outline" size={20} color={fg} />
      <AppText variant="h3" color={fg} style={styles.count}>
        {itemCount}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 44,
    minWidth: 64,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { marginLeft: spacing.xs },
});

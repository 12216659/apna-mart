import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { useCart } from '../../context/CartContext';
import { useOnBrand } from './layoutContext';
import { colors, radius } from '../../theme';

/**
 * Header cart button (identity v3): bag icon in a rounded square with a marigold count badge.
 * `onDark` = translucent white on the green header (automatic inside <Header>); default = outlined on white headers.
 * The count comes from CartContext (synced everywhere).
 */
export default function CartButton({ onPress, onDark: onDarkProp, testID }) {
  const { t } = useTranslation();
  const onBrand = useOnBrand();
  const onDark = onDarkProp ?? onBrand; // frosted automatically inside the brand header
  const { itemCount } = useCart();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('cart.cartWithCount', { count: itemCount })}
      hitSlop={4}
      style={({ pressed }) => [styles.box, onDark ? styles.onDark : styles.onLight, pressed && styles.pressed]}
    >
      <Ionicons name="bag-handle-outline" size={21} color={onDark ? colors.textOnPrimary : colors.textPrimary} />
      {itemCount > 0 ? (
        <View style={styles.badge} importantForAccessibility="no-hide-descendants">
          <AppText variant="micro" weight="extrabold" color={colors.dark}>
            {itemCount > 99 ? '99+' : itemCount}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onLight: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  onDark: { backgroundColor: colors.onPrimarySubtle },
  pressed: { opacity: 0.75 },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
});

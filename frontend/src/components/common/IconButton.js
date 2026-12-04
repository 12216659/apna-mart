import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { useOnBrand } from './layoutContext';
import { colors, radius, shadows, touchTarget } from '../../theme';

/**
 * Circular icon button. `variant`: 'surface' (white + soft shadow, as the image's back button),
 * 'primary' (green), 'dark' (small black cart button on cards), 'onDark' (on green headers), 'plain'.
 * `badge` renders a count pill (e.g. cart count).
 */
export default function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  variant = 'surface',
  size = touchTarget,
  iconSize,
  badge,
  rounded = 'square', // identity v2: rounded squares; pass 'circle' for round buttons
  disabled,
  style,
  testID,
  color, // overrides the icon colour (e.g. red filled heart)
  accessibilityState,
}) {
  // Inside the green brand header, light variants become frosted white (Home header buttons).
  const onBrand = useOnBrand();
  const tone = onBrand && ['surface', 'tint', 'plain'].includes(variant) ? 'onDark' : variant;
  const palette = {
    surface: {
      bg: colors.surface,
      fg: colors.textPrimary,
      shadow: shadows.none,
      border: colors.border,
    },
    primary: {
      bg: colors.primary,
      fg: colors.textOnPrimary,
      shadow: shadows.none,
    },
    dark: { bg: colors.dark, fg: colors.textOnPrimary, shadow: shadows.none },
    tint: { bg: colors.primaryTint, fg: colors.primary, shadow: shadows.none },
    plain: { bg: 'transparent', fg: colors.textPrimary, shadow: shadows.none },
    onDark: {
      bg: colors.onPrimarySubtle,
      fg: colors.textOnPrimary,
      shadow: shadows.none,
    },
  }[tone];

  const hit = Math.max(0, (touchTarget - size) / 2);

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      hitSlop={hit}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={({ pressed }) => [
        styles.base,
        palette.shadow,
        {
          width: size,
          height: size,
          borderRadius: rounded === 'circle' ? radius.pill : radius.md,
          borderWidth: palette.border ? 1 : 0,
          borderColor: palette.border,
          backgroundColor: palette.bg,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={iconSize || Math.round(size * 0.45)} color={color || palette.fg} />
      {badge ? (
        <View style={styles.badge} importantForAccessibility="no-hide-descendants">
          <AppText variant="micro" color={colors.textOnPrimary}>
            {badge > 99 ? '99+' : badge}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
});

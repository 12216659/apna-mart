import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { useOnBrand } from './layoutContext';
import { colors, radius, spacing, touchTarget } from '../../theme';

const VARIANTS = {
  primary: {
    bg: colors.primary,
    pressed: colors.primaryDark,
    fg: colors.textOnPrimary,
    border: 'transparent',
  },
  secondary: {
    bg: colors.primaryTint,
    pressed: colors.primarySoft,
    fg: colors.primaryDark,
    border: 'transparent',
  },
  outline: {
    bg: colors.surface,
    pressed: colors.surfaceMuted,
    fg: colors.primary,
    border: colors.primary,
  },
  ghost: {
    bg: 'transparent',
    pressed: colors.surfaceMuted,
    fg: colors.primary,
    border: 'transparent',
  },
  danger: {
    bg: colors.danger,
    pressed: colors.dangerDark,
    fg: colors.textOnPrimary,
    border: 'transparent',
  },
  accent: {
    bg: colors.accent,
    pressed: colors.accentDark,
    fg: colors.dark,
    border: 'transparent',
  },
  dark: {
    bg: colors.dark,
    pressed: '#000',
    fg: colors.textOnPrimary,
    border: 'transparent',
  },
};

const ON_BRAND = {
  bg: colors.onPrimarySubtle,
  pressed: colors.onPrimarySubtle,
  fg: colors.textOnPrimary,
  border: 'transparent',
};

const SIZES = {
  sm: { height: 34, px: spacing.md, icon: 16 },
  md: { height: 48, px: spacing.lg, icon: 18 },
  lg: { height: 54, px: spacing.xl, icon: 20 },
};

/** `truncate`: for labels with a name in them – ends with … inside the button instead of running past it. */
export default function Button({ title, onPress, variant = 'primary', size = 'md', icon, iconRight, loading = false, disabled = false, fullWidth = true, truncate = false, accessibilityLabel, style, testID }) {
  const onBrand = useOnBrand();
  // On the green header, light variants read as frosted white (e.g. "Clear" in Cart's header).
  const v = onBrand && ['ghost', 'secondary', 'outline'].includes(variant) ? ON_BRAND : VARIANTS[variant] || VARIANTS.primary;
  const s = SIZES[size] || SIZES.md;
  const inactive = disabled || loading;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      hitSlop={s.height < touchTarget ? (touchTarget - s.height) / 2 : 0}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: s.height,
          paddingHorizontal: s.px,
          backgroundColor: pressed && !inactive ? v.pressed : v.bg,
          borderColor: v.border,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          opacity: disabled && !loading ? 0.5 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={[styles.row, truncate && styles.rowFit]}>
          {icon ? <Ionicons name={icon} size={s.icon} color={v.fg} style={styles.iconLeft} /> : null}
          <AppText variant="button" color={v.fg} numberOfLines={1} style={truncate && styles.titleFit}>
            {title}
          </AppText>
          {iconRight ? <Ionicons name={iconRight} size={s.icon} color={v.fg} style={styles.iconRight} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowFit: { maxWidth: '100%' },
  titleFit: { flexShrink: 1 },
  iconLeft: { marginRight: spacing.sm },
  iconRight: { marginLeft: spacing.sm },
});

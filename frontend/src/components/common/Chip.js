import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { useOnBrand } from './layoutContext';
import { colors, radius, spacing } from '../../theme';

const TONES = {
  neutral: { bg: colors.surfaceMuted, fg: colors.textSecondary },
  primary: { bg: colors.primaryTint, fg: colors.primaryDark },
  accent: { bg: colors.accentTint, fg: colors.accentText },
  highlight: { bg: colors.accent, fg: colors.dark }, // marigold savings / promo tag
  danger: { bg: colors.dangerTint, fg: colors.danger },
  info: { bg: colors.infoTint, fg: colors.info },
};

/** Small tag (static) or filter chip (`onPress` + `selected`). `onDark` = for green headers. */
export default function Chip({ label, tone = 'neutral', icon, selected, onPress, disabled = false, onDark: onDarkProp, style, testID }) {
  const onBrand = useOnBrand();
  const onDark = onDarkProp ?? onBrand; // filter chips inside the brand header
  const t = onDark
    ? selected
      ? { bg: colors.surface, fg: colors.primaryDark }
      : { bg: colors.onPrimarySubtle, fg: colors.textOnPrimary }
    : selected
      ? {
          bg: colors.primaryTint,
          fg: colors.primaryDark,
          border: colors.primary,
        }
      : onPress
        ? { bg: colors.surface, fg: colors.textPrimary, border: colors.border } // filter chip at rest
        : TONES[tone] || TONES.neutral;
  const body = (
    <View style={[styles.chip, { backgroundColor: t.bg }, onPress && styles.interactive, onPress && { borderColor: t.border || 'transparent' }, disabled && styles.disabled, style]}>
      {icon ? <Ionicons name={icon} size={14} color={t.fg} style={styles.icon} /> : null}
      <AppText variant="label" color={t.fg} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: Boolean(selected), disabled }} hitSlop={6}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  interactive: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    minHeight: 34,
    borderWidth: 1,
  },
  icon: { marginRight: 4 },
  disabled: { opacity: 0.45 },
});

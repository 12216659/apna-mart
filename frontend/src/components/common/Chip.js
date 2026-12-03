import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { colors, radius, spacing } from '../../theme';

const TONES = {
  neutral: { bg: colors.surfaceMuted, fg: colors.textSecondary },
  primary: { bg: colors.primaryTint, fg: colors.primaryDark },
  accent: { bg: colors.accentTint, fg: '#8A5A00' },
  highlight: { bg: '#FFE27A', fg: colors.textPrimary }, // "In-store price" style from the reference
  danger: { bg: colors.dangerTint, fg: colors.danger },
  info: { bg: colors.infoTint, fg: colors.info },
};

/** Small tag (static) or filter chip (`onPress` + `selected`). `onDark` = for green headers. */
export default function Chip({ label, tone = 'neutral', icon, selected, onPress, onDark = false, style, testID }) {
  const t = onDark
    ? selected
      ? { bg: colors.surface, fg: colors.primaryDark }
      : { bg: colors.onPrimarySubtle, fg: colors.textOnPrimary }
    : selected
      ? { bg: colors.primary, fg: colors.textOnPrimary }
      : TONES[tone] || TONES.neutral;
  const body = (
    <View style={[styles.chip, { backgroundColor: t.bg }, onPress && styles.interactive, style]}>
      {icon ? <Ionicons name={icon} size={14} color={t.fg} style={styles.icon} /> : null}
      <AppText variant="label" color={t.fg} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(selected) }}
      hitSlop={6}
    >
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
  interactive: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, minHeight: 36 },
  icon: { marginRight: 4 },
});

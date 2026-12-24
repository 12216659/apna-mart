import { Pressable, ScrollView, StyleSheet } from 'react-native';

import AppText from './AppText';
import { colors, radius, spacing } from '../../theme';

/** Horizontal pill tabs (My Orders: All / Active / Completed / Cancelled; shop order states). */
export default function SegmentedTabs({ tabs, value, onChange, disabled = false, style }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[styles.row, style]}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            disabled={disabled}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled }}
            style={[styles.tab, active && styles.active, disabled && styles.disabled]}
          >
            <AppText variant="label" color={active ? colors.textOnPrimary : colors.textSecondary}>
              {tab.count != null ? `${tab.label} (${tab.count})` : tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { gap: spacing.sm, paddingVertical: spacing.sm, alignItems: 'center' },
  tab: {
    minHeight: 38,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  active: { backgroundColor: colors.primary, borderColor: colors.primary },
  disabled: { opacity: 0.45 },
});

import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { colors, radius } from '../../theme';

/**
 * Tiny overlay pill: `tone="danger"` for "New", `tone="dark"` with `icon="cart"` for the
 * in-cart count seen on the reference category tiles.
 */
export default function Badge({ label, icon, tone = 'danger', style }) {
  const bg = { danger: colors.danger, dark: colors.dark, primary: colors.primary, accent: colors.accent }[tone] || colors.danger;
  return (
    <View style={[styles.badge, { backgroundColor: bg }, style]}>
      {icon ? <Ionicons name={icon} size={10} color={colors.textOnPrimary} style={styles.icon} /> : null}
      <AppText variant="micro" color={colors.textOnPrimary}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  icon: { marginRight: 2 },
});

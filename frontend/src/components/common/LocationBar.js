import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { useLocation } from '../../context/LocationContext';
import { colors, spacing } from '../../theme';

/** "Shopping near ⌄ Ameerpet" control for the green header; opens the location chooser. */
export default function LocationBar({ onPress, onDark = true }) {
  const { t } = useTranslation();
  const { selected } = useLocation();
  const fg = onDark ? colors.textOnPrimary : colors.textPrimary;
  const label = selected?.label || t('location.unnamedPlace');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t('location.shoppingNear')} ${label}. ${t('location.change')}`}
      hitSlop={8}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      testID="location-bar"
    >
      <Ionicons name="location" size={20} color={onDark ? colors.accent : colors.primary} />
      <View style={styles.text}>
        <AppText variant="micro" color={fg} style={styles.caption}>
          {t('location.shoppingNear')}
        </AppText>
        <View style={styles.labelRow}>
          <AppText variant="h3" color={fg} numberOfLines={1} style={styles.label}>
            {label}
          </AppText>
          <Ionicons name="chevron-down" size={16} color={fg} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  pressed: { opacity: 0.8 },
  text: { marginLeft: spacing.xs, flexShrink: 1 },
  caption: { opacity: 0.85 },
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  label: { flexShrink: 1, marginRight: 2 },
});

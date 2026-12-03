import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, spacing } from '../../theme';

/**
 * Shown instead of the map when it can't render: no MAP_STYLE_URL, running in Expo Go (MapLibre
 * needs a development build), or tiles failed to load. Search and GPS still work around it.
 */
export default function MapUnavailable({ reason = 'unavailable', style }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.box, style]} accessibilityRole="text">
      <Ionicons name="map-outline" size={40} color={colors.textMuted} />
      <AppText variant="bodyMedium" color={colors.textSecondary} align="center" style={styles.text}>
        {t(`map.${reason}`, { defaultValue: t('map.unavailable') })}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted, padding: spacing.xxl },
  text: { marginTop: spacing.md, maxWidth: 280 },
});

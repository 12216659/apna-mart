import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { colors, spacing } from '../../theme';

/**
 * Placeholder brand mark (basket glyph + wordmark) until the real logo asset is supplied.
 * `inverse` = white version for green backgrounds.
 */
export default function Logo({ size = 56, inverse = false, showName = true, showTagline = false }) {
  const { t } = useTranslation();
  const fg = inverse ? colors.primary : colors.textOnPrimary;
  const bg = inverse ? colors.surface : colors.primary;
  const text = inverse ? colors.textOnPrimary : colors.textPrimary;
  return (
    <View style={styles.wrap} accessibilityRole="image" accessibilityLabel={t('app.name')}>
      <View style={[styles.mark, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: bg }]}>
        <Ionicons name="basket" size={size * 0.55} color={fg} />
        <View style={[styles.dot, { width: size * 0.18, height: size * 0.18, borderRadius: size * 0.09 }]} />
      </View>
      {showName ? (
        <AppText variant="display" color={text} style={styles.name}>
          {t('app.name')}
        </AppText>
      ) : null}
      {showTagline ? (
        <AppText variant="body" color={inverse ? colors.textOnPrimary : colors.textSecondary} align="center">
          {t('app.tagline')}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  mark: { alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: '14%', right: '14%', backgroundColor: colors.accent },
  name: { marginTop: spacing.md, letterSpacing: 1.5 },
});


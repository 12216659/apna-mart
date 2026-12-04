import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, spacing } from '../../theme';

/** End-of-feed sign-off (reference: the big faded tagline + heart at the bottom of Home). */
export default function BrandFooter() {
  const { t } = useTranslation();
  return (
    <View style={styles.wrap} accessible accessibilityLabel={`${t('home.brand')}. ${t('home.tagline')}`}>
      <AppText variant="display" color={colors.watermark} style={styles.tagline}>
        {t('home.tagline')} <Ionicons name="heart" size={30} color={colors.danger} />
      </AppText>
      <AppText variant="label" color={colors.textMuted} style={styles.brand}>
        {t('home.brand')}
      </AppText>
      <AppText variant="caption" color={colors.textMuted}>
        {t('home.madeWithLove')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.xxxl,
    paddingBottom: spacing.xl,
  },
  tagline: { fontSize: 38, lineHeight: 44, letterSpacing: -1 },
  brand: { marginTop: spacing.lg, letterSpacing: 2 },
});

import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, radius, spacing } from '../../theme';

/** Explains the service-range rule (each store serves its own area). Informational only – the backend enforces it. */
export default function RadiusNotice({ style }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.box, style]}>
      <Ionicons name="navigate-circle-outline" size={18} color={colors.primaryDark} />
      <AppText variant="bodySm" color={colors.primaryDark} style={styles.text}>
        {t('location.radiusNotice')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryTint,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { marginLeft: spacing.sm, flex: 1 },
});

import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import useNetworkStatus from '../../hooks/useNetworkStatus';
import { colors, spacing } from '../../theme';

/** Global banner shown whenever the device is known to be offline. Mounted once at the root. */
export default function OfflineBanner() {
  const { t } = useTranslation();
  const { isOffline } = useNetworkStatus();
  if (!isOffline) return null;
  return (
    <View style={styles.bar} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <Ionicons name="cloud-offline-outline" size={16} color={colors.textOnPrimary} />
      <AppText variant="label" color={colors.textOnPrimary} style={styles.text}>
        {t('offline.banner')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.dark,
    paddingVertical: spacing.sm,
  },
  text: { marginLeft: spacing.sm },
});

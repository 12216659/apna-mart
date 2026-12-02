// Shown while AuthContext restores the session. F2 adds the branded launch animation.
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Loader, Logo } from '../../components/common';
import { useAuth, AUTH_STATUS } from '../../context/AuthContext';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

export default function SplashScreen() {
  const { t } = useTranslation();
  const { status, restoreError, restore, logout } = useAuth();
  const failed = status === AUTH_STATUS.RESTORE_FAILED;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Logo inverse size={88} showTagline />
      <View style={styles.bottom}>
        {failed ? (
          <View style={styles.failed}>
            <AppText variant="body" color={colors.textOnPrimary} align="center">
              {errorMessage(restoreError, t)}
            </AppText>
            <Button title={t('common.retry')} variant="outline" onPress={restore} />
            <Button title={t('common.continue')} variant="ghost" onPress={logout} style={styles.ghost} />
          </View>
        ) : (
          <Loader />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  bottom: { position: 'absolute', bottom: 64, left: spacing.xxl, right: spacing.xxl },
  failed: { gap: spacing.md },
  ghost: { opacity: 0.9 },
});

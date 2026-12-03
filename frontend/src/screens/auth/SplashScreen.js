// Branded launch screen. Plays a short logo animation while AuthContext restores the session
// (tokens from SecureStore → GET /users/me). Calls onFinish when the animation is done; the
// RootNavigator moves on once both the animation and the restore have finished.
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Logo } from '../../components/common';
import { useAuth, AUTH_STATUS } from '../../context/AuthContext';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

export default function SplashScreen({ onFinish }) {
  const { t } = useTranslation();
  const { status, restoreError, restore, logout } = useAuth();
  const failed = status === AUTH_STATUS.RESTORE_FAILED;
  const [logo] = useState(() => new Animated.Value(0));
  const [text] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          logo.setValue(1);
          text.setValue(1);
          onFinish?.();
          return;
        }
        Animated.sequence([
          Animated.timing(logo, { toValue: 1, duration: 520, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
          Animated.timing(text, { toValue: 1, duration: 360, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.delay(250),
        ]).start(() => !cancelled && onFinish?.());
      });
    return () => {
      cancelled = true;
    };
  }, [logo, text, onFinish]);

  return (
    <View style={styles.root} accessibilityLabel={`${t('app.name')}. ${t('app.tagline')}`}>
      <StatusBar style="light" />
      <View style={styles.circleA} />
      <View style={styles.circleB} />
      <Animated.View style={{ opacity: logo, transform: [{ scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
        <Logo inverse size={96} showName={false} />
      </Animated.View>
      <Animated.View
        style={[styles.text, { opacity: text, transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}
      >
        <AppText variant="display" color={colors.textOnPrimary} align="center" style={styles.name}>
          {t('app.name')}
        </AppText>
        <AppText variant="body" color={colors.textOnPrimary} align="center" style={styles.tagline}>
          {t('app.tagline')}
        </AppText>
      </Animated.View>

      {failed ? (
        <View style={styles.failed}>
          <AppText variant="body" color={colors.textOnPrimary} align="center">
            {errorMessage(restoreError, t)}
          </AppText>
          <Button title={t('common.retry')} variant="outline" icon="refresh" onPress={restore} />
          <Button title={t('auth.login')} variant="ghost" onPress={logout} style={styles.ghost} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, overflow: 'hidden' },
  circleA: { position: 'absolute', width: 420, height: 420, borderRadius: 210, backgroundColor: colors.primaryDark, opacity: 0.35, top: -160, right: -140 },
  circleB: { position: 'absolute', width: 300, height: 300, borderRadius: 150, backgroundColor: colors.primaryDark, opacity: 0.25, bottom: -120, left: -110 },
  text: { marginTop: spacing.xl, alignItems: 'center' },
  name: { letterSpacing: 2 },
  tagline: { marginTop: spacing.xs, opacity: 0.92 },
  failed: { position: 'absolute', bottom: 56, left: spacing.xxl, right: spacing.xxl, gap: spacing.md },
  ghost: { opacity: 0.95 },
});

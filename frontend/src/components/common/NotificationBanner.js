import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { colors, radius, shadows, spacing } from '../../theme';

/** Where a notification leads, per role (F11). Returns [routeName, params] or null. */
export function notificationTarget(n, role) {
  const orderId = n?.data?.orderId;
  if (role === 'customer') {
    if (n.data?.route === 'DeliveryOtp' && orderId) return ['DeliveryOtp', { orderId }];
    if (orderId) return ['OrderDetails', { orderId }];
    if (n.data?.route === 'Help') return ['Help'];
  }
  if (role === 'shopkeeper' && orderId) return ['ShopOrderDetails', { orderId }];
  if (role === 'delivery') return ['DeliveryTabs', { screen: 'DeliveryDashboard' }];
  return null;
}

const SHOW_MS = 6000;

/**
 * In-app banner for a notification that arrives while the app is open (push covers the closed
 * app on development builds). Tap opens the related screen; it hides itself after a few seconds.
 * `navigationRef` comes from App (the banner sits outside the navigators).
 */
export default function NotificationBanner({ navigationRef }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { latest, dismissLatest } = useNotifications();

  useEffect(() => {
    if (!latest) return undefined;
    const id = setTimeout(dismissLatest, SHOW_MS);
    return () => clearTimeout(id);
  }, [latest, dismissLatest]);

  if (!latest) return null;
  const target = notificationTarget(latest, user?.role);
  const open = () => {
    dismissLatest();
    if (target && navigationRef?.isReady?.()) navigationRef.navigate(...target);
  };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + spacing.sm }]}>
      <Pressable
        onPress={open}
        accessibilityRole="alert"
        accessibilityLabel={`${latest.title}. ${latest.body}`}
        style={({ pressed }) => [styles.banner, shadows.raised, pressed && styles.pressed]}
        testID="notification-banner"
      >
        <View style={styles.icon}>
          <Ionicons name="notifications" size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <AppText variant="label" numberOfLines={1}>
            {latest.title}
          </AppText>
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
            {latest.body}
          </AppText>
        </View>
        <Pressable onPress={dismissLatest} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md, alignItems: 'center', zIndex: 50 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, width: '100%', maxWidth: 520, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  pressed: { opacity: 0.9 },
  icon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});

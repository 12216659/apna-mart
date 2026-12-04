// F11: the Notifications + About sections shared by the customer Profile, shop More and rider
// Profile screens. Routes come from navigation/accountScreens.js.
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import Card from './Card';
import SectionHeader from './SectionHeader';
import { useNotifications } from '../../context/NotificationContext';
import { colors, radius, spacing } from '../../theme';

function Row({ icon, label, route, count, testID }) {
  const navigation = useNavigation();
  return (
    <Pressable
      onPress={() => navigation.navigate(route)}
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count}` : label}
      testID={testID}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Ionicons name={icon} size={18} color={colors.primaryDark} />
      </View>
      <AppText variant="bodyMedium" style={styles.label}>
        {label}
      </AppText>
      {count ? (
        <View style={styles.badge}>
          <AppText variant="caption" color={colors.textPrimary} style={styles.badgeText}>
            {count > 99 ? '99+' : count}
          </AppText>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

export default function AccountLinks() {
  const { t } = useTranslation();
  const { unreadCount } = useNotifications();
  return (
    <>
      <SectionHeader title={t('notifications.title')} />
      <Card padded={false}>
        <Row icon="notifications-outline" label={t('notifications.title')} route="Notifications" count={unreadCount} testID="link-notifications" />
        <Row icon="options-outline" label={t('profile.notifications')} route="NotificationSettings" testID="link-notification-settings" />
      </Card>
      <SectionHeader title={t('profile.about')} />
      <Card padded={false}>
        <Row icon="help-circle-outline" label={t('profile.help')} route="Help" testID="link-help" />
        <Row icon="shield-checkmark-outline" label={t('profile.privacy')} route="PrivacyPolicy" testID="link-privacy" />
        <Row icon="document-text-outline" label={t('profile.terms')} route="Terms" testID="link-terms" />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  pressed: { backgroundColor: colors.surfaceMuted },
  label: { flex: 1 },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontWeight: '700' },
});

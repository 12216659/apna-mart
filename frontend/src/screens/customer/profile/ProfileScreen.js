// Customer profile (F2 version): identity, language, links to later-phase screens, logout.
// Edit profile, notification settings, help and legal pages are completed in F11.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Avatar, Card, Chip, ConfirmDialog, Header, Screen, SectionHeader } from '../../../components/common';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { LANGUAGES } from '../../../config/constants';
import { colors, spacing } from '../../../theme';

function Row({ icon, label, onPress, danger, testID }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.textPrimary} />
      <AppText variant="bodyMedium" color={danger ? colors.danger : colors.textPrimary} style={styles.rowLabel}>
        {label}
      </AppText>
      {!danger ? <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} /> : null}
    </Pressable>
  );
}

export default function ProfileScreen({ navigation }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { lang, changeLanguage } = useLanguage();
  const [confirm, setConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const doLogout = async () => {
    setLoggingOut(true);
    await logout(); // RootNavigator returns to the auth stack
  };

  return (
    <Screen scroll>
      <Header title={t('profile.title')} />
      <Card elevated style={styles.identity}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
        <View style={styles.identityText}>
          <AppText variant="h2" numberOfLines={1}>
            {user?.fullName}
          </AppText>
          {user?.username ? (
            <AppText variant="bodySm" color={colors.textSecondary}>
              @{user.username}
            </AppText>
          ) : null}
          {user?.phoneMasked || user?.phone ? (
            <AppText variant="bodySm" color={colors.textSecondary}>
              {user.phoneMasked || user.phone}
            </AppText>
          ) : null}
        </View>
      </Card>

      <SectionHeader title={t('profile.account')} />
      <Card padded={false}>
        <Row icon="receipt-outline" label={t('profile.orders')} onPress={() => navigation.navigate('OrdersTab')} />
        <Row icon="location-outline" label={t('profile.addresses')} onPress={() => navigation.navigate('AddressList')} />
        <Row icon="heart-outline" label={t('profile.favourites')} onPress={() => navigation.navigate('FavouritesTab')} />
      </Card>

      <SectionHeader title={t('profile.preferences')} />
      <Card>
        <AppText variant="label" color={colors.textSecondary}>
          {t('profile.language')}
        </AppText>
        <View style={styles.langs}>
          {LANGUAGES.map((l) => (
            <Chip key={l.code} label={l.label} selected={lang === l.code} onPress={() => changeLanguage(l.code)} />
          ))}
        </View>
      </Card>
      <Card padded={false} style={styles.gapTop}>
        <Row icon="notifications-outline" label={t('profile.notifications')} onPress={() => navigation.navigate('NotificationSettings')} />
      </Card>

      <SectionHeader title={t('profile.about')} />
      <Card padded={false}>
        <Row icon="help-circle-outline" label={t('profile.help')} onPress={() => navigation.navigate('Help')} />
        <Row icon="shield-checkmark-outline" label={t('profile.privacy')} onPress={() => navigation.navigate('PrivacyPolicy')} />
        <Row icon="document-text-outline" label={t('profile.terms')} onPress={() => navigation.navigate('Terms')} />
      </Card>

      <Card padded={false} style={styles.gapTop}>
        <Row icon="log-out-outline" label={t('profile.logout')} danger onPress={() => setConfirm(true)} testID="profile-logout" />
      </Card>
      <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.version}>
        {t('app.name')} · v{Constants.expoConfig?.version}
      </AppText>

      <ConfirmDialog
        visible={confirm}
        title={t('profile.logoutConfirm')}
        confirmLabel={t('profile.logout')}
        destructive
        loading={loggingOut}
        onCancel={() => setConfirm(false)}
        onConfirm={doLogout}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center' },
  identityText: { flex: 1, marginLeft: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: spacing.lg },
  pressed: { backgroundColor: colors.surfaceMuted },
  rowLabel: { flex: 1, marginLeft: spacing.md },
  langs: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' },
  gapTop: { marginTop: spacing.md },
  version: { marginTop: spacing.xl },
});

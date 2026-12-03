// "More" tab for shopkeepers (F7): owner + store, Earnings, Store settings, language, logout.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AccountLinks, AppText, Avatar, Card, Chip, ConfirmDialog, Header, Screen, SectionHeader } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useShopStore } from '../../hooks/useShop';
import { LANGUAGES } from '../../config/constants';
import { colors, spacing } from '../../theme';

function Row({ icon, label, hint, onPress, danger, testID }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.textPrimary} />
      <View style={styles.flex}>
        <AppText variant="bodyMedium" color={danger ? colors.danger : colors.textPrimary}>
          {label}
        </AppText>
        {hint ? (
          <AppText variant="caption" color={colors.textSecondary}>
            {hint}
          </AppText>
        ) : null}
      </View>
      {!danger ? <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} /> : null}
    </Pressable>
  );
}

export default function ShopMoreScreen({ navigation }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { lang, changeLanguage } = useLanguage();
  const store = useShopStore();
  const [confirm, setConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  return (
    <Screen scroll>
      <Header title={t('tabs.more')} />
      <Card elevated style={styles.identity}>
        <Avatar uri={user?.avatarUrl} name={store.data?.name || user?.fullName} size={56} />
        <View style={styles.flex}>
          <AppText variant="h3" numberOfLines={1}>
            {store.data?.name ?? ' '}
          </AppText>
          <AppText variant="bodySm" color={colors.textSecondary} numberOfLines={1}>
            {[user?.fullName, user?.username ? `@${user.username}` : null].filter(Boolean).join(' · ')}
          </AppText>
          {store.data ? (
            <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
              {store.data.hoursLabel}
            </AppText>
          ) : null}
        </View>
      </Card>

      <SectionHeader title={t('shop.more.business')} />
      <Card padded={false}>
        <Row icon="wallet-outline" label={t('shop.earn.title')} hint={t('shop.more.earningsHint')} onPress={() => navigation.navigate('Earnings')} testID="more-earnings" />
        <Row icon="settings-outline" label={t('shop.settings.title')} hint={t('shop.more.settingsHint')} onPress={() => navigation.navigate('StoreSettings')} testID="more-settings" />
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

      <AccountLinks />

      <Card padded={false} style={styles.gapTop}>
        <Row icon="log-out-outline" label={t('profile.logout')} danger onPress={() => setConfirm(true)} testID="more-logout" />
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
        onConfirm={async () => {
          setLoggingOut(true);
          await logout();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  pressed: { backgroundColor: colors.surfaceMuted },
  langs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  gapTop: { marginTop: spacing.lg },
  version: { marginTop: spacing.xl, marginBottom: spacing.xxl },
});

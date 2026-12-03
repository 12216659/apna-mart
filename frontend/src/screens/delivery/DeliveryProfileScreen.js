// Delivery partner profile (F8): identity, vehicle, pay per delivery, language, logout.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';

import { AccountLinks, AppText, Avatar, Button, Card, Chip, ConfirmDialog, Header, InlineAlert, Screen, SectionHeader } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useDeliveryMe, useDeliveryMutations } from '../../hooks/useDelivery';
import { LANGUAGES } from '../../config/constants';
import { formatCurrency } from '../../utils/format';
import { colors, spacing } from '../../theme';

export default function DeliveryProfileScreen() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { lang, changeLanguage } = useLanguage();
  const me = useDeliveryMe();
  const { setOnline } = useDeliveryMutations();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const v = me.data?.vehicle;

  // Going offline first stops location sharing on the server too.
  const doLogout = async () => {
    setBusy(true);
    setError('');
    try {
      if (me.data?.online) await setOnline.mutateAsync(false);
      await logout();
    } catch (e) {
      setBusy(false);
      setConfirm(false);
      setError(e?.code === 'HAS_ACTIVE_DELIVERY' ? t('rider.online.finishFirst') : e?.message || '');
    }
  };

  return (
    <Screen scroll>
      <Header title={t('tabs.profile')} />
      <Card elevated style={styles.identity}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={56} />
        <View style={styles.flex}>
          <AppText variant="h3" numberOfLines={1}>
            {user?.fullName}
          </AppText>
          <AppText variant="bodySm" color={colors.textSecondary}>
            {[user?.username ? `@${user.username}` : null, user?.phoneMasked].filter(Boolean).join(' · ')}
          </AppText>
        </View>
      </Card>

      <SectionHeader title={t('rider.profile.work')} />
      <Card>
        <View style={styles.row}>
          <AppText variant="body" color={colors.textSecondary} style={styles.flex}>
            {t('rider.profile.vehicle')}
          </AppText>
          <AppText variant="bodyMedium">{v ? [t(`rider.vehicles.${v.type}`), v.number].filter(Boolean).join(' · ') : '—'}</AppText>
        </View>
        <View style={[styles.row, styles.gap]}>
          <AppText variant="body" color={colors.textSecondary} style={styles.flex}>
            {t('rider.profile.pay')}
          </AppText>
          <AppText variant="bodyMedium">{me.data ? formatCurrency(me.data.payPerDelivery) : '—'}</AppText>
        </View>
        <AppText variant="caption" color={colors.textSecondary} style={styles.gap}>
          {t('rider.profile.payNote')}
        </AppText>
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

      <InlineAlert message={error} style={styles.gapTop} />
      <Button title={t('profile.logout')} variant="ghost" icon="log-out-outline" onPress={() => setConfirm(true)} style={styles.gapTop} testID="rider-logout" />
      <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.version}>
        {t('app.name')} · v{Constants.expoConfig?.version}
      </AppText>
      <ConfirmDialog
        visible={confirm}
        title={t('profile.logoutConfirm')}
        message={me.data?.online ? t('rider.profile.logoutOffline') : undefined}
        confirmLabel={t('profile.logout')}
        destructive
        loading={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={doLogout}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  gap: { marginTop: spacing.sm },
  langs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  gapTop: { marginTop: spacing.lg },
  version: { marginTop: spacing.xl, marginBottom: spacing.xxl },
});

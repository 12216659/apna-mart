// Notification settings (F11): which kinds of notification this person gets (keys depend on role,
// from GET /notifications/preferences) and push on this phone. Push is only asked for after the
// screen explains why, and only works on a development/store build (not Expo Go or web).
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Button, Card, Header, InlineAlert, Screen, SectionHeader } from '../../components/common';
import { useNotificationPreferences } from '../../hooks/useNotificationList';
import { enablePush, pushUnavailableReason } from '../../services/notificationService';
import { colors, spacing } from '../../theme';

function PrefRow({ prefKey, value, onChange, disabled }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <AppText variant="bodyMedium">{t(`notifSettings.keys.${prefKey}.title`)}</AppText>
        <AppText variant="caption" color={colors.textSecondary}>
          {t(`notifSettings.keys.${prefKey}.body`)}
        </AppText>
      </View>
      <Switch
        value={Boolean(value)}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={colors.surface} activeThumbColor={colors.surface}
        accessibilityLabel={t(`notifSettings.keys.${prefKey}.title`)}
        testID={`pref-${prefKey}`}
      />
    </View>
  );
}

export default function NotificationSettingsScreen() {
  const { t } = useTranslation();
  const prefs = useNotificationPreferences();
  const [push, setPush] = useState({ status: null, reason: pushUnavailableReason(), busy: false, error: '' });

  const turnOnPush = async () => {
    setPush((p) => ({ ...p, busy: true, error: '' }));
    try {
      const res = await enablePush();
      setPush((p) => ({ ...p, busy: false, status: res.status, reason: res.reason || p.reason }));
    } catch (e) {
      setPush((p) => ({ ...p, busy: false, error: e?.message || t('errors.generic') }));
    }
  };

  const keys = prefs.data?.keys || [];
  const values = prefs.data?.preferences || {};

  return (
    <Screen scroll>
      <Header title={t('notifSettings.title')} back large={false} />

      <SectionHeader title={t('notifSettings.inApp')} />
      <AsyncContent loading={prefs.isLoading} error={prefs.error} onRetry={prefs.refetch} isEmpty={!keys.length} empty={{ icon: 'notifications-outline', title: t('notifSettings.none'), body: '' }}>
        <Card padded={false}>
          {keys.map((k) => (
            <PrefRow key={k} prefKey={k} value={values[k]} disabled={prefs.update.isPending} onChange={(v) => prefs.update.mutate({ [k]: v })} />
          ))}
        </Card>
        {prefs.update.error ? <InlineAlert tone="danger" message={prefs.update.error.message} style={styles.gapTop} /> : null}
        <AppText variant="caption" color={colors.textSecondary} style={styles.note}>
          {t('notifSettings.alwaysOn')}
        </AppText>
      </AsyncContent>

      <SectionHeader title={t('notifSettings.push')} />
      <Card>
        {push.status === 'registered' ? (
          <InlineAlert tone="success" message={t('notifSettings.pushOn')} />
        ) : push.status === 'denied' ? (
          <InlineAlert tone="warning" message={t('notifSettings.pushDenied')} />
        ) : push.reason ? (
          <InlineAlert tone="info" message={t(`notifSettings.unavailable.${push.reason}`)} />
        ) : (
          <>
            <AppText variant="body" color={colors.textSecondary}>
              {t('notifSettings.pushWhy')}
            </AppText>
            <Button title={t('notifSettings.pushEnable')} icon="notifications-outline" onPress={turnOnPush} loading={push.busy} style={styles.gapTop} testID="push-enable" />
          </>
        )}
        {push.error ? <InlineAlert tone="danger" message={push.error} style={styles.gapTop} /> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.md },
  note: { marginTop: spacing.sm, marginHorizontal: spacing.xs },
});

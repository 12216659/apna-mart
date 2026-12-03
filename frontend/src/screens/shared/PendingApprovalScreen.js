// Shown to shopkeepers / delivery partners whose account is not approved yet (or was rejected).
// They can refresh their status or log out; nothing else in their role app is reachable.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Illustration, InlineAlert, Screen } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

export default function PendingApprovalScreen() {
  const { t } = useTranslation();
  const { user, refreshUser, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState({ text: '', tone: 'info' });
  const rejected = user?.approvalStatus === 'rejected';

  const check = async () => {
    setChecking(true);
    setNote({ text: '', tone: 'info' });
    try {
      const me = await refreshUser();
      if (me?.approvalStatus === 'pending') setNote({ text: t('pending.stillPending'), tone: 'info' });
      // approved → RootNavigator switches to the role app automatically.
    } catch (e) {
      setNote({ text: errorMessage(e, t), tone: 'danger' });
    } finally {
      setChecking(false);
    }
  };

  const bodyKey = user?.role === ROLES.SHOPKEEPER ? 'pending.bodyStore' : 'pending.bodyPartner';

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.center}>
        <Illustration scene={user?.role === ROLES.SHOPKEEPER ? 'stores' : 'delivery'} size={200} />
        <AppText variant="h1" align="center" style={styles.title} accessibilityRole="header">
          {rejected ? t('pending.rejectedTitle') : t('pending.title')}
        </AppText>
        <AppText variant="body" color={colors.textSecondary} align="center" style={styles.body}>
          {rejected
            ? user?.approvalNote
              ? t('pending.rejectedBody', { reason: user.approvalNote })
              : t('pending.noReason')
            : t(bodyKey, { name: user?.fullName ?? '' })}
        </AppText>
      </View>
      <InlineAlert message={note.text} tone={note.tone} />
      <View style={styles.actions}>
        {!rejected ? <Button title={t('pending.checkStatus')} icon="refresh" onPress={check} loading={checking} testID="pending-check" /> : null}
        <Button title={t('profile.logout')} variant="ghost" onPress={logout} testID="pending-logout" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: spacing.xxl },
  body: { marginTop: spacing.md, maxWidth: 360 },
  actions: { gap: spacing.sm, paddingBottom: spacing.lg, width: '100%', maxWidth: 480, alignSelf: 'center' },
});

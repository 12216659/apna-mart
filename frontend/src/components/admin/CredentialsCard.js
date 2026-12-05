import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateTime } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';
import { tabular } from './AdminKit';

/**
 * One-time display of an admin-issued temporary password (after approval or an access reset).
 * The backend also sends it by SMS and never returns it again, so this lives only in the screen's
 * state: once the admin taps Done (or leaves) it is gone.
 */
export default function CredentialsCard({ credentials, onDone }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  if (!credentials) return null;
  return (
    <View style={styles.card} accessibilityLiveRegion="polite" testID="credentials-card">
      <AppText variant="h3">{t('admin.cred.title')}</AppText>
      <AppText variant="bodySm" color={colors.textSecondary} style={styles.gap}>
        {t('admin.cred.body', { phone: credentials.sentTo })}
      </AppText>
      <View style={styles.row}>
        <AppText variant="caption" color={colors.textSecondary} style={styles.label}>
          {t('admin.cred.username')}
        </AppText>
        <AppText variant="bodyMedium" selectable testID="credentials-username">
          {credentials.username}
        </AppText>
      </View>
      <View style={styles.row}>
        <AppText variant="caption" color={colors.textSecondary} style={styles.label}>
          {t('admin.cred.password')}
        </AppText>
        <AppText variant="h3" selectable style={[styles.mono, tabular]} testID="credentials-password">
          {credentials.temporaryPassword}
        </AppText>
      </View>
      <AppText variant="caption" color={colors.textSecondary} style={styles.gap}>
        {t('admin.cred.expires', { time: formatDateTime(credentials.expiresAt, lang) })}
      </AppText>
      <Button title={t('admin.cred.done')} size="sm" fullWidth={false} onPress={onDone} style={styles.gap} testID="credentials-done" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.accentTint, marginBottom: spacing.lg },
  gap: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  label: { width: 140 },
  mono: { letterSpacing: 1 },
});

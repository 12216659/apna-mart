import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import Button from './Button';
import { colors, spacing } from '../../theme';

export default function EmptyState({ icon = 'basket-outline', title, body, actionLabel, onAction, style }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={36} color={colors.primary} />
      </View>
      <AppText variant="h2" align="center">
        {title || t('empty.title')}
      </AppText>
      <AppText variant="body" color={colors.textSecondary} align="center" style={styles.body}>
        {body ?? t('empty.body')}
      </AppText>
      {actionLabel && onAction ? <Button title={actionLabel} onPress={onAction} fullWidth={false} style={styles.btn} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, flexGrow: 1 },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  body: { marginTop: spacing.sm, maxWidth: 320 },
  btn: { marginTop: spacing.xl, alignSelf: 'center' },
});

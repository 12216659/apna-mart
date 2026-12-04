import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { colors, spacing } from '../../theme';

/** "Stores to help you save ........ Show all" */
export default function SectionHeader({ title, subtitle, actionLabel, onAction, style }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.title}>
        <AppText variant="h2" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color={colors.textMuted} style={styles.subtitle}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {onAction ? (
        <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${actionLabel || t('common.seeAll')}: ${title}`}>
          <View style={styles.action}>
            <AppText variant="label" color={colors.primary}>
              {actionLabel || t('common.seeAll')}
            </AppText>
            <Ionicons name="chevron-forward" size={14} color={colors.primary} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  title: { flex: 1 },
  subtitle: { marginTop: 2 },
});

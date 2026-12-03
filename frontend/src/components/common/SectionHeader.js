import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { colors, spacing } from '../../theme';

/** "Stores to help you save ........ Show all" */
export default function SectionHeader({ title, actionLabel, onAction, style }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.row, style]}>
      <AppText variant="h2" style={styles.title} accessibilityRole="header">
        {title}
      </AppText>
      {onAction ? (
        <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${actionLabel || t('common.seeAll')}: ${title}`}>
          <AppText variant="bodySm" color={colors.textSecondary}>
            {actionLabel || t('common.seeAll')}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xxl, marginBottom: spacing.md },
  title: { flex: 1 },
});

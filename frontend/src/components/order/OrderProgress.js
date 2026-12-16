import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, spacing } from '../../theme';

/** Four-part progress bar of an order. `stages` come from progressStages() (backend status history). */
export default function OrderProgress({ stages = [], style }) {
  const { t } = useTranslation();
  const at = stages.find((s) => s.current) || [...stages].reverse().find((s) => s.done);
  return (
    <View style={[styles.row, style]} accessible accessibilityRole="progressbar" accessibilityLabel={at ? t(at.labelKey) : undefined} testID="order-progress">
      {stages.map((s) => {
        const on = s.done || s.current;
        return (
          <View key={s.key} style={styles.stage}>
            <View style={[styles.bar, on && styles.on]} />
            <AppText variant="micro" align="center" numberOfLines={2} color={s.current ? colors.primaryDark : on ? colors.textPrimary : colors.textSecondary}>
              {t(s.labelKey)}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.xs },
  stage: { flex: 1, gap: spacing.xs },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border },
  on: { backgroundColor: colors.primary },
});

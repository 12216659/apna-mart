import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { formatDateTime } from '../../utils/format';
import { useLanguage } from '../../context/LanguageContext';
import { colors, spacing } from '../../theme';

/**
 * Vertical timeline. `steps`: [{ key, done, current, at?, label?, note? }] – built by the screen from the backend
 * status history. Delivery and pickup orders pass different step lists.
 */
export default function OrderTimeline({ steps = [], cancelled = false }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  return (
    <View accessibilityRole="list">
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        const color = cancelled && step.current ? colors.danger : step.done || step.current ? colors.primary : colors.border;
        const icon = cancelled && step.current ? 'close' : step.done ? 'checkmark' : null;
        return (
          <View key={step.key} style={styles.row} accessibilityLabel={step.label || t(`order.status.${step.key}`)}>
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  {
                    borderColor: color,
                    backgroundColor: step.done ? color : colors.surface,
                  },
                ]}
              >
                {icon ? <Ionicons name={icon} size={12} color={colors.textOnPrimary} /> : step.current ? <View style={[styles.inner, { backgroundColor: color }]} /> : null}
              </View>
              {!last ? (
                <View
                  style={[
                    styles.line,
                    {
                      backgroundColor: step.done ? colors.primary : colors.border,
                    },
                  ]}
                />
              ) : null}
            </View>
            <View style={styles.text}>
              <AppText variant={step.current ? 'h3' : 'body'} color={step.done || step.current ? colors.textPrimary : colors.textSecondary}>
                {step.label || t(`order.status.${step.key}`, { defaultValue: step.key })}
              </AppText>
              {step.at ? (
                <AppText variant="caption" color={colors.textSecondary}>
                  {formatDateTime(step.at, lang)}
                </AppText>
              ) : step.note ? (
                <AppText variant="caption" color={colors.textSecondary}>
                  {step.note}
                </AppText>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', minHeight: 56 },
  rail: { width: 28, alignItems: 'center' },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: { width: 8, height: 8, borderRadius: 4 },
  line: { width: 2, flex: 1, marginVertical: 2 },
  text: { flex: 1, marginLeft: spacing.md, paddingBottom: spacing.md },
});

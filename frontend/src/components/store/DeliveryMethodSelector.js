import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * Home Delivery vs Store Pickup. `options` come from the backend:
 *   [{ method: 'delivery'|'pickup', available, description, feeLabel }]
 * Fee/description text is rendered exactly as provided; unavailable options are disabled.
 */
export default function DeliveryMethodSelector({ options = [], value, onChange }) {
  const { t } = useTranslation();
  const meta = {
    delivery: { icon: 'bicycle-outline', title: t('store.delivery') },
    pickup: { icon: 'storefront-outline', title: t('store.pickup') },
  };
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {options.map((opt) => {
        const m = meta[opt.method];
        if (!m) return null;
        const selected = value === opt.method;
        const disabled = !opt.available;
        return (
          <Pressable
            key={opt.method}
            onPress={() => !disabled && onChange(opt.method)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            style={[styles.option, selected && styles.selected, disabled && styles.disabled]}
          >
            <View style={styles.head}>
              <Ionicons name={m.icon} size={20} color={selected ? colors.primary : colors.textSecondary} />
              <AppText variant="h3" style={styles.title} color={selected ? colors.primaryDark : colors.textPrimary}>
                {m.title}
              </AppText>
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={18} color={selected ? colors.primary : colors.border} />
            </View>
            {opt.feeLabel ? (
              <AppText variant="label" color={colors.textPrimary} style={styles.line}>
                {opt.feeLabel}
              </AppText>
            ) : null}
            {opt.description ? (
              <AppText variant="caption" color={colors.textSecondary} style={styles.line}>
                {opt.description}
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  option: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: radius.lg,
    padding: spacing.md,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  selected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  disabled: { opacity: 0.45 },
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, marginLeft: spacing.sm },
  line: { marginTop: spacing.xs },
});

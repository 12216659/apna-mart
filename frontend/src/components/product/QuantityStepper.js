import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, radius } from '../../theme';

/**
 * − qty + control. `max` comes from backend available stock; the backend still validates.
 * While `busy` (a cart call in flight) both buttons are disabled to avoid racing updates.
 */
export default function QuantityStepper({ value, onIncrement, onDecrement, max, busy = false, size = 'md', testID }) {
  const { t } = useTranslation();
  const dims = size === 'sm' ? { h: 32, icon: 16, w: 32 } : { h: 40, icon: 18, w: 40 };
  const atMax = max != null && value >= max;

  return (
    <View style={[styles.wrap, { height: dims.h }]} testID={testID} accessibilityLabel={t('product.quantity', { count: value })}>
      <Pressable
        onPress={onDecrement}
        disabled={busy || value <= 0}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t('product.decrease')}
        style={[styles.btn, { width: dims.w }]}
      >
        <Ionicons name={value <= 1 ? 'trash-outline' : 'remove'} size={dims.icon} color={colors.textOnPrimary} />
      </Pressable>
      <View style={styles.value}>
        {busy ? (
          <ActivityIndicator size="small" color={colors.textOnPrimary} />
        ) : (
          <AppText variant="h3" color={colors.textOnPrimary}>
            {value}
          </AppText>
        )}
      </View>
      <Pressable
        onPress={onIncrement}
        disabled={busy || atMax}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t('product.increase')}
        style={[styles.btn, { width: dims.w, opacity: atMax ? 0.4 : 1 }]}
      >
        <Ionicons name="add" size={dims.icon} color={colors.textOnPrimary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, borderRadius: radius.pill, alignSelf: 'flex-start' },
  btn: { height: '100%', alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 24, alignItems: 'center' },
});

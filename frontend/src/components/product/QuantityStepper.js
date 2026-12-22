import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, radius } from '../../theme';

/**
 * − qty + control. `max` comes from backend available stock; the backend still validates.
 * While `busy` (a cart call in flight) no new call starts, so updates never race; taps made meanwhile
 * are kept and sent one at a time once each call finishes (the number shows where they lead).
 * Removing the item (− at 1) only works when nothing is saving.
 */
export default function QuantityStepper({ value, onIncrement, onDecrement, max, busy = false, size = 'md', testID }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(0); // taps not sent yet: + adds 1, − takes 1
  const dims = size === 'sm' ? { h: 32, icon: 16, w: 30 } : { h: 42, icon: 18, w: 40 };
  const shown = value + pending;
  const calls = useRef({ onIncrement, onDecrement });
  useEffect(() => {
    calls.current = { onIncrement, onDecrement }; // screens pass new functions on every render
  });
  const atMax = max != null && shown >= max;

  // Send the next kept tap when the previous call has finished; drop the rest if a call fails.
  useEffect(() => {
    if (busy || pending === 0) return;
    const up = pending > 0;
    Promise.resolve().then(() => {
      setPending((p) => (up ? p - 1 : p + 1));
      Promise.resolve(up ? calls.current.onIncrement() : calls.current.onDecrement()).catch(() => setPending(0));
    });
  }, [busy, pending]);

  const increase = () => {
    if (atMax) return;
    if (busy) setPending((p) => p + 1);
    else onIncrement();
  };
  const decrease = () => {
    if (!busy) onDecrement();
    else if (shown > 1) setPending((p) => p - 1);
  };

  return (
    <View style={[styles.wrap, { height: dims.h }]} testID={testID} accessibilityLabel={t('product.quantity', { count: shown })}>
      <Pressable
        onPress={decrease}
        disabled={shown <= 0 || (busy && shown <= 1)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t('product.decrease')}
        style={[styles.btn, { width: dims.w }]}
      >
        <Ionicons name={shown <= 1 ? 'trash-outline' : 'remove'} size={dims.icon} color={colors.textOnPrimary} />
      </Pressable>
      <View style={styles.value}>
        {busy && pending === 0 ? (
          <ActivityIndicator size="small" color={colors.textOnPrimary} />
        ) : (
          <AppText variant="h3" color={colors.textOnPrimary}>
            {shown}
          </AppText>
        )}
      </View>
      <Pressable
        onPress={increase}
        disabled={atMax}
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
  wrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, borderRadius: radius.sm, alignSelf: 'flex-start' },
  btn: { height: '100%', alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 24, alignItems: 'center' },
});

// Full-screen "Payment successful" that plays once after an online payment and then fades into the order
// page beneath it. It only celebrates: the caller shows it after the backend has verified the payment.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, spacing } from '../../theme';

const CIRCLE = 116;
const timing = (value, duration, easing = Easing.out(Easing.cubic)) => Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: true });

/** `amount` and `detail` are ready-made texts. A tap skips it. */
export default function PaymentSuccess({ amount, detail, onDone }) {
  const { t } = useTranslation();
  const [v] = useState(() => ({ circle: new Animated.Value(0), tick: new Animated.Value(0), ring: new Animated.Value(0), text: new Animated.Value(0), leave: new Animated.Value(0) }));
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let running = null;
    let gone = false;
    const play = (animation) => {
      running = animation;
      animation.start(({ finished }) => finished && !gone && done.current?.());
    };
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (gone) return;
        if (reduce) {
          [v.circle, v.tick, v.text].forEach((x) => x.setValue(1));
          play(Animated.sequence([Animated.delay(1500), timing(v.leave, 1)]));
          return;
        }
        play(
          Animated.sequence([
            Animated.parallel([
              Animated.spring(v.circle, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }),
              Animated.sequence([Animated.delay(220), timing(v.tick, 340, Easing.out(Easing.back(2)))]),
              Animated.sequence([Animated.delay(260), timing(v.ring, 900)]),
              Animated.sequence([Animated.delay(420), timing(v.text, 380)]),
            ]),
            Animated.delay(700),
            timing(v.leave, 380, Easing.inOut(Easing.quad)),
          ])
        );
      });
    return () => {
      gone = true;
      running?.stop();
    };
  }, [v]);

  const ring = (to) => ({ opacity: v.ring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.4, 0] }), transform: [{ scale: v.ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, to] }) }] });

  return (
    <Animated.View style={[styles.root, { opacity: v.leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]} testID="payment-success">
      <Pressable style={styles.fill} onPress={() => done.current?.()} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" accessibilityLabel={[t('payment.success'), amount, detail].filter(Boolean).join('. ')}>
        <View style={styles.center}>
          <Animated.View style={[styles.ring, ring(2.5)]} />
          <Animated.View style={[styles.ring, ring(1.8)]} />
          <Animated.View style={[styles.circle, { transform: [{ scale: v.circle }] }]}>
            <Animated.View style={{ opacity: v.tick, transform: [{ scale: v.tick.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>
              <Ionicons name="checkmark" size={68} color={colors.primary} />
            </Animated.View>
          </Animated.View>
        </View>
        <Animated.View style={[styles.text, { opacity: v.text, transform: [{ translateY: v.text.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
          <AppText variant="h1" color={colors.textOnPrimary} align="center">
            {t('payment.success')}
          </AppText>
          {amount ? (
            <AppText variant="display" color={colors.textOnPrimary} align="center">
              {amount}
            </AppText>
          ) : null}
          {detail ? (
            <AppText variant="body" color={colors.textOnPrimary} align="center">
              {detail}
            </AppText>
          ) : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.primary, zIndex: 10, elevation: 10, overflow: 'hidden' },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  center: { width: CIRCLE, height: CIRCLE, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, backgroundColor: colors.textOnPrimary },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, backgroundColor: colors.textOnPrimary, alignItems: 'center', justifyContent: 'center' },
  text: { marginTop: spacing.xxl, gap: spacing.xs, alignItems: 'center' },
});

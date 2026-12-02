import { useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import AppText from './AppText';
import { OTP_LENGTH } from '../../config/constants';
import { colors, radius, spacing } from '../../theme';

/**
 * Single hidden TextInput driving N visual boxes – supports paste and SMS autofill
 * (`textContentType="oneTimeCode"`, `autoComplete="sms-otp"`).
 */
export default function OtpInput({ value = '', onChange, length = OTP_LENGTH, error, autoFocus, accessibilityLabel, testID }) {
  const ref = useRef(null);
  const digits = value.split('');

  return (
    <View>
      <Pressable onPress={() => ref.current?.focus()} style={styles.row} accessible={false}>
        {Array.from({ length }).map((_, i) => {
          const active = i === Math.min(value.length, length - 1);
          return (
            <View
              key={i}
              style={[styles.box, active && styles.boxActive, error && styles.boxError, digits[i] && styles.boxFilled]}
            >
              <AppText variant="h1">{digits[i] || ''}</AppText>
            </View>
          );
        })}
      </Pressable>
      <TextInput
        ref={ref}
        testID={testID}
        value={value}
        onChangeText={(text) => onChange?.(text.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus={autoFocus}
        accessibilityLabel={accessibilityLabel}
        style={styles.hidden}
      />
      {error ? (
        <AppText variant="caption" color={colors.danger} align="center" style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  box: {
    flex: 1,
    aspectRatio: 0.85,
    maxWidth: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  boxActive: { borderColor: colors.primary },
  boxError: { borderColor: colors.danger },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1 },
  error: { marginTop: spacing.sm },
});

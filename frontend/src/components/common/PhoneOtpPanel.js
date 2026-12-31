// Code boxes, "sent to" line and resend timer shown under a phone field (see hooks/usePhoneOtp).
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import OtpInput from './OtpInput';
import env from '../../config/env';
import { OTP_LENGTH } from '../../config/constants';
import { formatSeconds } from '../../hooks/useCountdown';
import { colors, spacing } from '../../theme';

/** `onComplete(code)` runs once all digits are in (optional). `onResend` sends a new code. */
export default function PhoneOtpPanel({ otp, onComplete, onResend }) {
  const { t } = useTranslation();
  if (!otp.sent) return null;

  const change = (value) => {
    otp.setCode(value);
    if (otp.error) otp.setError('');
    if (value.length === OTP_LENGTH && !otp.locked) onComplete?.(value);
  };

  return (
    <View style={styles.wrap}>
      <AppText variant="label" color={colors.textPrimary} style={styles.label}>
        {t('otp.enterCode')}
      </AppText>
      <OtpInput value={otp.code} onChange={change} autoFocus error={otp.error || undefined} accessibilityLabel={t('otp.codeLabel')} testID="phone-otp-input" />
      <View style={styles.row}>
        <AppText variant="caption" color={colors.textSecondary}>
          {t(otp.sent.channel === 'whatsapp' ? 'otp.sentToWhatsapp' : 'otp.sentTo', { phone: otp.sent.phoneMasked })}
        </AppText>
        {otp.wait > 0 ? (
          <AppText variant="caption" color={colors.textSecondary}>
            {t('otp.notReceivedIn', { time: formatSeconds(otp.wait) })}
          </AppText>
        ) : (
          <Pressable onPress={onResend} disabled={otp.sending} hitSlop={12} accessibilityRole="button" testID="phone-otp-resend">
            <AppText variant="label" color={otp.sending ? colors.textSecondary : colors.primary}>
              {t('otp.resend')}
            </AppText>
          </Pressable>
        )}
      </View>
      {env.useDevMocks ? (
        <AppText variant="caption" color={colors.textSecondary} style={styles.dev}>
          {t('otp.devHint')}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { marginBottom: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm, minHeight: 24 },
  dev: { marginTop: spacing.xs },
});

// Phone verification for signup, unverified login and password reset.
// The pending verification (verificationId, masked phone, timers) lives in AuthContext memory.
// We only say "code sent" when the backend returned sent: true, and never display the code.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, EmptyState, InlineAlert, OtpInput, useToast } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import useCountdown, { formatSeconds } from '../../hooks/useCountdown';
import env from '../../config/env';
import { OTP_LENGTH } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

export default function OtpScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { pendingVerification: pv, setPendingVerification, verifyOtp, resendOtp } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false); // attempts exhausted or code expired → must resend
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const resend = useCountdown(pv?.resendAfter ?? 0);
  const expiry = useCountdown(pv?.expiresIn ?? 0);

  const expired = Boolean(pv) && pv.expiresIn > 0 && expiry.remaining === 0;

  const submit = async (value = code) => {
    if (!pv || value.length !== OTP_LENGTH || verifying || locked) return;
    setVerifying(true);
    setError('');
    try {
      const data = await verifyOtp(pv.verificationId, value);
      if (pv.purpose === 'reset' && data?.resetToken) navigation.replace('ResetPassword');
      // Shop applications: no session – show the application (just submitted, or looked up).
      if (pv.purpose === 'application' || pv.purpose === 'application_status') navigation.replace('ShopApplicationStatus', { justSubmitted: pv.purpose === 'application' });
      // signup/login: session started → RootNavigator switches navigator.
    } catch (e) {
      setCode('');
      switch (e?.code) {
        case 'OTP_INVALID': {
          const left = e.details?.attemptsLeft;
          setError(left != null ? t('otp.invalid', { count: left }) : errorMessage(e, t));
          break;
        }
        case 'OTP_EXPIRED':
          setLocked(true);
          setError(t('otp.expired'));
          break;
        case 'OTP_ATTEMPTS_EXCEEDED':
          setLocked(true);
          setError(t('otp.tooMany'));
          break;
        case 'VERIFICATION_EXPIRED':
          setPendingVerification(null);
          break;
        default:
          setError(errorMessage(e, t));
      }
    } finally {
      setVerifying(false);
    }
  };

  // Auto-submit once all digits are entered.
  const onCodeChange = (value) => {
    setCode(value);
    if (value.length === OTP_LENGTH) submit(value);
  };

  const onResend = async () => {
    if (!pv || resend.remaining > 0 || resending) return;
    setResending(true);
    setError('');
    try {
      const otp = await resendOtp(pv.verificationId);
      setPendingVerification(otp, pv.purpose);
      resend.start(otp.resendAfter ?? 30);
      expiry.start(otp.expiresIn ?? 0);
      setLocked(false);
      setCode('');
      if (otp.sent) toast.show(t('otp.resent'), 'success');
    } catch (e) {
      if (e?.code === 'OTP_RESEND_TOO_SOON' && e.details?.retryAfter) {
        resend.start(e.details.retryAfter);
        setError(t('otp.waitBeforeResend', { seconds: e.details.retryAfter }));
      } else if (e?.code === 'VERIFICATION_EXPIRED') {
        setPendingVerification(null);
      } else {
        setError(errorMessage(e, t));
      }
    } finally {
      setResending(false);
    }
  };

  if (!pv) {
    return (
      <AuthLayout title={t('otp.title')}>
        <EmptyState icon="time-outline" title={t('otp.sessionExpired')} body="" actionLabel={t('common.back')} onAction={() => navigation.goBack()} />
      </AuthLayout>
    );
  }

  const blocked = locked || expired;

  return (
    <AuthLayout title={t('otp.title')} subtitle={pv.sent ? t(pv.channel === 'whatsapp' ? 'otp.subtitleWhatsapp' : 'otp.subtitle', { phone: pv.phoneMasked }) : undefined}>
      {!pv.sent ? <InlineAlert message={t('errors.generic')} /> : null}
      <InlineAlert message={error || (expired && !locked ? t('otp.expired') : '')} />

      <OtpInput value={code} onChange={onCodeChange} autoFocus accessibilityLabel={t('otp.codeLabel')} error={undefined} testID="otp-input" />

      {pv.expiresIn > 0 && !blocked ? (
        <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.timer}>
          {t('otp.expiresIn', { time: formatSeconds(expiry.remaining) })}
        </AppText>
      ) : null}

      <Button
        title={t('otp.verify')}
        onPress={() => submit()}
        loading={verifying}
        disabled={code.length !== OTP_LENGTH || blocked}
        style={styles.verify}
        testID="otp-verify"
      />

      <View style={styles.resendRow}>
        {resend.remaining > 0 ? (
          <AppText variant="body" color={colors.textSecondary}>
            {t('otp.resendIn', { time: formatSeconds(resend.remaining) })}
          </AppText>
        ) : (
          <Pressable onPress={onResend} disabled={resending} hitSlop={10} accessibilityRole="button" testID="otp-resend">
            <AppText variant="bodyMedium" color={resending ? colors.textSecondary : colors.primary}>
              {t('otp.resend')}
            </AppText>
          </Pressable>
        )}
      </View>

      {pv.purpose === 'signup' || pv.purpose === 'application' || pv.purpose === 'application_status' ? (
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityRole="button" style={styles.change}>
          <AppText variant="bodyMedium" color={colors.textSecondary}>
            {t('otp.changeNumber')}
          </AppText>
        </Pressable>
      ) : null}

      {env.useDevMocks ? (
        <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.dev}>
          {t('otp.devHint')}
        </AppText>
      ) : null}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  timer: { marginTop: spacing.md },
  verify: { marginTop: spacing.xl },
  resendRow: { alignItems: 'center', marginTop: spacing.xl, minHeight: 24 },
  change: { alignSelf: 'center', marginTop: spacing.lg },
  dev: { marginTop: spacing.xxl },
});

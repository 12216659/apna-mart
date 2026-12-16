// Customer sign-up: name, username and a phone number proved with an OTP. One request creates the
// account and signs in, so nobody is left with a half-made account.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { Trans, useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, FormField, InlineAlert, PhoneOtpPanel } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import useDebounce from '../../hooks/useDebounce';
import usePhoneOtp from '../../hooks/usePhoneOtp';
import { signupSchema } from '../../validation/authSchemas';
import { isValidIndianMobile, sanitizePhoneInput, toE164 } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

const SERVER_FIELD_CODES = {
  USERNAME_TAKEN: { field: 'username', messageKey: 'auth.usernameTaken' },
  PHONE_EXISTS: { field: 'phone', messageKey: 'auth.phoneExists' },
};
const USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;

/** Live "username available" hint. Purely advisory – registration re-checks on the server. */
function useUsernameAvailability(username, checkUsername) {
  const debounced = useDebounce((username || '').trim().toLowerCase(), 500);
  const [result, setResult] = useState({ name: '', state: 'idle' });

  useEffect(() => {
    if (!USERNAME_RE.test(debounced)) return undefined;
    const controller = new AbortController();
    let alive = true;
    checkUsername(debounced, { signal: controller.signal })
      .then((r) => alive && setResult({ name: debounced, state: r?.available ? 'available' : 'taken' }))
      .catch(() => alive && setResult({ name: debounced, state: 'idle' })); // offline etc. – stay quiet
    return () => {
      alive = false;
      controller.abort();
    };
  }, [debounced, checkUsername]);

  const current = (username || '').trim().toLowerCase();
  if (!USERNAME_RE.test(current)) return 'idle';
  if (result.name !== current || current !== debounced) return 'checking';
  return result.state;
}

export default function SignupScreen({ navigation }) {
  const { t } = useTranslation();
  const { signUpWithOtp, checkUsername } = useAuth();
  const otp = usePhoneOtp('register');
  const [formError, setFormError] = useState('');
  const [phoneExists, setPhoneExists] = useState(false);

  const { control, handleSubmit, setError, trigger, getValues, formState } = useForm({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: '', username: '', phone: '', acceptedTerms: false },
    mode: 'onTouched',
  });
  const [username, phone] = useWatch({ control, name: ['username', 'phone'] });
  const availability = useUsernameAvailability(username, checkUsername);

  // Takes back a code that was sent to a number which has since been edited.
  const onPhoneInput = (text) => {
    const next = sanitizePhoneInput(text);
    if (otp.sent && toE164(next) !== otp.sent.phone) otp.reset();
    setPhoneExists(false);
    return next;
  };

  const showError = (e) => {
    if (e?.code === 'PHONE_EXISTS') {
      setPhoneExists(true);
      otp.reset();
    }
    if (!otp.reject(e) && !applyServerErrors(e, setError, t, SERVER_FIELD_CODES)) setFormError(errorMessage(e, t));
  };

  const sendCode = async () => {
    setFormError('');
    setPhoneExists(false);
    if (!(await trigger('phone'))) return;
    try {
      await otp.send(toE164(getValues('phone')));
    } catch (e) {
      showError(e);
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    if (!otp.complete) {
      if (otp.sent) otp.setError(t(otp.locked ? 'otp.expired' : 'otp.enterAll'));
      else setFormError(t('auth.sendOtpFirst'));
      return;
    }
    try {
      await signUpWithOtp({
        fullName: values.fullName,
        username: values.username,
        phone: otp.sent.phone,
        acceptedTerms: values.acceptedTerms,
        verificationId: otp.sent.verificationId,
        code: otp.code,
      });
      // RootNavigator switches to the customer app automatically.
    } catch (e) {
      showError(e);
    }
  });

  const usernameHint =
    availability === 'checking' ? t('auth.usernameChecking') : availability === 'available' ? t('auth.usernameAvailable') : undefined;
  const canSend = isValidIndianMobile(phone) && !otp.sending && !otp.sent;

  return (
    <AuthLayout
      title={t('auth.createAccount')}
      subtitle={t('auth.signupSubtitle')}
      footer={
        <View style={styles.footerRow}>
          <AppText variant="body" color={colors.textSecondary}>
            {t('auth.haveAccount')}{' '}
          </AppText>
          <Pressable onPress={() => navigation.replace('Login')} hitSlop={10} accessibilityRole="link" accessibilityLabel={t('auth.login')}>
            <AppText variant="bodyMedium" color={colors.primary}>
              {t('auth.login')}
            </AppText>
          </Pressable>
        </View>
      }
    >
      <InlineAlert message={formError} />
      <FormField control={control} name="fullName" label={t('auth.fullNameLabel')} placeholder={t('auth.fullNamePlaceholder')} leftIcon="person-outline" autoComplete="name" textContentType="name" testID="signup-name" />
      <FormField
        control={control}
        name="username"
        label={t('auth.usernameLabel')}
        placeholder={t('auth.usernamePlaceholder')}
        leftIcon="at-outline"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username-new"
        textContentType="username"
        transform={(v) => v.toLowerCase().replace(/\s/g, '')}
        hint={usernameHint}
        testID="signup-username"
      />
      {availability === 'taken' && !formState.errors.username ? (
        <View style={styles.takenRow} accessibilityLiveRegion="polite">
          <Ionicons name="close-circle" size={14} color={colors.danger} />
          <AppText variant="caption" color={colors.danger} style={styles.takenText}>
            {t('auth.usernameTaken')}
          </AppText>
        </View>
      ) : null}
      <FormField
        control={control}
        name="phone"
        label={t('auth.phoneLabel')}
        placeholder={t('auth.phonePlaceholder')}
        prefix="+91"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        transform={onPhoneInput}
        right={
          otp.sent ? (
            <Ionicons name="checkmark-circle" size={20} color={colors.primary} accessibilityLabel={t('otp.codeSent')} />
          ) : (
            <Button title={t('otp.send')} size="sm" variant="secondary" fullWidth={false} onPress={sendCode} loading={otp.sending} disabled={!canSend} style={styles.send} testID="signup-send-otp" />
          )
        }
        testID="signup-phone"
      />
      {phoneExists ? (
        <Button title={t('auth.loginInstead')} variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.replace('Login')} style={styles.loginInstead} />
      ) : null}
      <PhoneOtpPanel otp={otp} onResend={sendCode} />

      <Controller
        control={control}
        name="acceptedTerms"
        render={({ field: { value, onChange }, fieldState: { error } }) => (
          <View style={styles.terms}>
            <View style={styles.termsRow}>
              <Pressable onPress={() => onChange(!value)} hitSlop={12} accessibilityRole="checkbox" accessibilityState={{ checked: value }} accessibilityLabel={t('auth.agreeLabel')} testID="signup-terms">
                <Ionicons name={value ? 'checkbox' : 'square-outline'} size={22} color={error ? colors.danger : value ? colors.primary : colors.textSecondary} />
              </Pressable>
              <AppText variant="bodySm" color={colors.textSecondary} style={styles.termsText}>
                <Trans
                  i18nKey="auth.agree"
                  components={{
                    privacy: <AppText variant="bodySm" weight="semibold" color={colors.primary} accessibilityRole="link" onPress={() => navigation.navigate('PrivacyPolicy')} />,
                    terms: <AppText variant="bodySm" weight="semibold" color={colors.primary} accessibilityRole="link" onPress={() => navigation.navigate('Terms')} />,
                  }}
                />
              </AppText>
            </View>
            {error ? (
              <AppText variant="caption" color={colors.danger} accessibilityLiveRegion="polite">
                {t(error.message, { defaultValue: error.message })}
              </AppText>
            ) : null}
          </View>
        )}
      />

      <Button title={t('auth.register')} onPress={onSubmit} loading={formState.isSubmitting} testID="signup-submit" />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  takenRow: { flexDirection: 'row', alignItems: 'center', marginTop: -spacing.md, marginBottom: spacing.lg },
  takenText: { marginLeft: spacing.xs, flex: 1 },
  send: { alignSelf: 'center', marginRight: -spacing.xs },
  loginInstead: { marginTop: -spacing.sm, marginBottom: spacing.lg },
  terms: { marginBottom: spacing.lg, gap: spacing.xs },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  termsText: { flex: 1, paddingTop: 2 },
  footerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' },
});

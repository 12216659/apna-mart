// Log in with a mobile number + OTP (default) or with username/phone + password. Google below both.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, FormField, GoogleButton, InlineAlert, PhoneOtpPanel, useToast } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import useGoogleSignIn from '../../hooks/useGoogleSignIn';
import usePhoneOtp from '../../hooks/usePhoneOtp';
import { loginSchema, phoneLoginSchema } from '../../validation/authSchemas';
import { normaliseIdentifier, sanitizePhoneInput, toE164 } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

const CODE_MESSAGES = {
  INVALID_CREDENTIALS: 'auth.invalidCredentials',
  ACCOUNT_SUSPENDED: 'auth.accountSuspended',
  NO_ACCOUNT: 'auth.noAccountForPhone',
};

function PhoneLogin({ navigation }) {
  const { t } = useTranslation();
  const { verifyOtp } = useAuth();
  const otp = usePhoneOtp('phone_login');
  const [failure, setFailure] = useState(null); // { message, signup? }
  const [verifying, setVerifying] = useState(false);
  const { control, handleSubmit, setError, formState } = useForm({ resolver: zodResolver(phoneLoginSchema), defaultValues: { phone: '' }, mode: 'onTouched' });

  const showError = (e) => {
    if (e?.code === 'NO_ACCOUNT') otp.reset(); // the code was right, so it is used up
    if (otp.reject(e)) return;
    if (CODE_MESSAGES[e?.code]) setFailure({ message: t(CODE_MESSAGES[e.code]), signup: e.code === 'NO_ACCOUNT' });
    else if (!applyServerErrors(e, setError, t)) setFailure({ message: errorMessage(e, t) });
  };

  const sendCode = handleSubmit(async ({ phone }) => {
    setFailure(null);
    try {
      await otp.send(toE164(phone));
    } catch (e) {
      showError(e);
    }
  });

  const verify = async (code = otp.code) => {
    if (verifying || !otp.sent) return;
    setVerifying(true);
    setFailure(null);
    try {
      await verifyOtp(otp.sent.verificationId, code); // RootNavigator switches to the role's navigator
    } catch (e) {
      showError(e);
    } finally {
      setVerifying(false);
    }
  };

  const onPhoneInput = (text) => {
    const next = sanitizePhoneInput(text);
    if (otp.sent && toE164(next) !== otp.sent.phone) otp.reset();
    return next;
  };

  return (
    <>
      <InlineAlert message={failure?.message}>
        {failure?.signup ? <Button title={t('auth.createAccountCta')} variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.replace('Signup')} style={styles.alertAction} /> : null}
      </InlineAlert>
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
        onSubmitEditing={otp.sent ? undefined : sendCode}
        testID="login-phone"
      />
      <PhoneOtpPanel otp={otp} onComplete={verify} onResend={sendCode} />
      {otp.sent ? (
        <Button title={t('auth.verifyLogin')} onPress={() => verify()} loading={verifying} disabled={!otp.complete} testID="login-verify" />
      ) : (
        <Button title={t('otp.send')} onPress={sendCode} loading={formState.isSubmitting} testID="login-send-otp" />
      )}
    </>
  );
}

function PasswordLogin({ navigation }) {
  const { t } = useTranslation();
  const { signIn, setPendingVerification } = useAuth();
  const [formError, setFormError] = useState('');
  const { control, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
    mode: 'onTouched',
  });

  const onSubmit = handleSubmit(async ({ identifier, password }) => {
    setFormError('');
    try {
      await signIn({ identifier: normaliseIdentifier(identifier), password });
      // RootNavigator switches to the role's navigator automatically.
    } catch (e) {
      if (e?.code === 'PHONE_NOT_VERIFIED' && e.details?.verificationId) {
        setPendingVerification(e.details, 'login');
        navigation.navigate('OtpVerify');
        return;
      }
      if (CODE_MESSAGES[e?.code]) {
        setFormError(t(CODE_MESSAGES[e.code]));
        return;
      }
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });

  return (
    <>
      <InlineAlert message={formError} />
      <FormField
        control={control}
        name="identifier"
        label={t('auth.identifierLabel')}
        placeholder={t('auth.identifierPlaceholder')}
        leftIcon="person-outline"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
        testID="login-identifier"
      />
      <FormField
        control={control}
        name="password"
        label={t('auth.passwordLabel')}
        placeholder={t('auth.passwordPlaceholder')}
        leftIcon="lock-closed-outline"
        secure
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        testID="login-password"
      />
      <Pressable onPress={() => navigation.navigate('ForgotPassword')} hitSlop={10} accessibilityRole="link" accessibilityLabel={t('auth.forgotPassword')} style={styles.forgot}>
        <AppText variant="bodyMedium" color={colors.primary}>
          {t('auth.forgotPassword')}
        </AppText>
      </Pressable>
      <Button title={t('auth.login')} onPress={onSubmit} loading={formState.isSubmitting} testID="login-submit" />
    </>
  );
}

export default function LoginScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const google = useGoogleSignIn();
  const [method, setMethod] = useState('otp'); // 'otp' | 'password'
  const [googleError, setGoogleError] = useState('');

  const onGoogle = async () => {
    if (!google.configured) {
      toast.show(t('auth.googleNotConfigured'), 'info', 4000);
      return;
    }
    setGoogleError('');
    try {
      await google.signIn();
    } catch (e) {
      setGoogleError(errorMessage(e, t));
    }
  };

  return (
    <AuthLayout
      title={t('auth.welcomeBack')}
      subtitle={t('auth.loginSubtitle')}
      footer={
        <View style={styles.footerRow}>
          <AppText variant="body" color={colors.textSecondary}>
            {t('auth.noAccount')}{' '}
          </AppText>
          <Pressable onPress={() => navigation.replace('Signup')} hitSlop={10} accessibilityRole="link" accessibilityLabel={t('auth.signup')}>
            <AppText variant="bodyMedium" color={colors.primary}>
              {t('auth.signup')}
            </AppText>
          </Pressable>
        </View>
      }
    >
      {method === 'otp' ? <PhoneLogin navigation={navigation} /> : <PasswordLogin navigation={navigation} />}
      <Button title={t(method === 'otp' ? 'auth.usePassword' : 'auth.useOtp')} variant="ghost" onPress={() => setMethod(method === 'otp' ? 'password' : 'otp')} style={styles.toggle} testID="login-method" />

      <View style={styles.orRow}>
        <View style={styles.line} />
        <AppText variant="caption" color={colors.textSecondary} style={styles.or}>
          {t('auth.or')}
        </AppText>
        <View style={styles.line} />
      </View>
      <InlineAlert message={googleError} />
      <GoogleButton onPress={onGoogle} loading={google.loading} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  alertAction: { marginTop: spacing.sm },
  forgot: { alignSelf: 'flex-end', marginTop: -spacing.sm, marginBottom: spacing.xl },
  toggle: { marginTop: spacing.sm },
  orRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, marginBottom: spacing.xl },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { marginHorizontal: spacing.md },
  footerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' },
});

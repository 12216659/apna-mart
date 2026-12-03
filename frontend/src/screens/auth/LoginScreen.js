import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, FormField, GoogleButton, InlineAlert, useToast } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import useGoogleSignIn from '../../hooks/useGoogleSignIn';
import { loginSchema } from '../../validation/authSchemas';
import { normaliseIdentifier } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

const CODE_MESSAGES = {
  INVALID_CREDENTIALS: 'auth.invalidCredentials',
  ACCOUNT_SUSPENDED: 'auth.accountSuspended',
};

export default function LoginScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { signIn, setPendingVerification } = useAuth();
  const google = useGoogleSignIn();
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

  const onGoogle = async () => {
    if (!google.configured) {
      toast.show(t('auth.googleNotConfigured'), 'info', 4000);
      return;
    }
    setFormError('');
    try {
      await google.signIn();
    } catch (e) {
      setFormError(errorMessage(e, t));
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

      <View style={styles.orRow}>
        <View style={styles.line} />
        <AppText variant="caption" color={colors.textSecondary} style={styles.or}>
          {t('auth.or')}
        </AppText>
        <View style={styles.line} />
      </View>
      <GoogleButton onPress={onGoogle} loading={google.loading} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', marginTop: -spacing.sm, marginBottom: spacing.xl },
  orRow: { flexDirection: 'row', alignItems: 'center', marginVertical: spacing.xl },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { marginHorizontal: spacing.md },
  footerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' },
});

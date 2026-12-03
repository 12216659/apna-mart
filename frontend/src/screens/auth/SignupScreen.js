import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, FormField, InlineAlert } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import useDebounce from '../../hooks/useDebounce';
import { signupSchema } from '../../validation/authSchemas';
import { sanitizePhoneInput, toE164 } from '../../utils/phone';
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
  const { register, checkUsername, setPendingVerification } = useAuth();
  const [formError, setFormError] = useState('');
  const [phoneExists, setPhoneExists] = useState(false);

  const { control, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: '', username: '', phone: '', password: '', confirmPassword: '' },
    mode: 'onTouched',
  });
  const username = useWatch({ control, name: 'username' });
  const availability = useUsernameAvailability(username, checkUsername);

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    setPhoneExists(false);
    try {
      const otp = await register({
        fullName: values.fullName,
        username: values.username,
        phone: toE164(values.phone),
        password: values.password,
      });
      setPendingVerification(otp, 'signup');
      navigation.navigate('OtpVerify');
    } catch (e) {
      if (e?.code === 'PHONE_EXISTS') setPhoneExists(true);
      if (!applyServerErrors(e, setError, t, SERVER_FIELD_CODES)) setFormError(errorMessage(e, t));
    }
  });

  const usernameHint =
    availability === 'checking' ? t('auth.usernameChecking') : availability === 'available' ? t('auth.usernameAvailable') : undefined;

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
        transform={sanitizePhoneInput}
        testID="signup-phone"
      />
      {phoneExists ? (
        <Button title={t('auth.loginInstead')} variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.replace('Login')} style={styles.loginInstead} />
      ) : null}
      <FormField control={control} name="password" label={t('auth.passwordLabel')} placeholder={t('auth.passwordPlaceholder')} hint={t('auth.passwordHint')} leftIcon="lock-closed-outline" secure autoComplete="new-password" textContentType="newPassword" testID="signup-password" />
      <FormField control={control} name="confirmPassword" label={t('auth.confirmPasswordLabel')} leftIcon="lock-closed-outline" secure autoComplete="new-password" textContentType="newPassword" onSubmitEditing={onSubmit} testID="signup-confirm" />

      <Button title={t('common.continue')} onPress={onSubmit} loading={formState.isSubmitting} testID="signup-submit" />
      <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.terms}>
        {t('auth.termsNote')}
      </AppText>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  takenRow: { flexDirection: 'row', alignItems: 'center', marginTop: -spacing.md, marginBottom: spacing.lg },
  takenText: { marginLeft: spacing.xs, flex: 1 },
  loginInstead: { marginTop: -spacing.sm, marginBottom: spacing.lg },
  terms: { marginTop: spacing.lg },
  footerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' },
});

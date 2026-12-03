import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AuthLayout, Button, EmptyState, FormField, InlineAlert, useToast } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { resetSchema } from '../../validation/authSchemas';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';

export default function ResetPasswordScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { resetToken, setResetToken, resetPassword } = useAuth();
  const [formError, setFormError] = useState('');
  const { control, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
    mode: 'onTouched',
  });

  const backToLogin = () => navigation.reset({ index: 1, routes: [{ name: 'Landing' }, { name: 'Login' }] });

  const onSubmit = handleSubmit(async ({ newPassword }) => {
    setFormError('');
    try {
      await resetPassword({ resetToken, newPassword });
      setResetToken(null);
      toast.show(t('reset.success'), 'success', 4000);
      backToLogin();
    } catch (e) {
      if (e?.code === 'RESET_TOKEN_EXPIRED') {
        setResetToken(null);
        return;
      }
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });

  if (!resetToken) {
    return (
      <AuthLayout title={t('reset.title')}>
        <EmptyState icon="time-outline" title={t('reset.expired')} body="" actionLabel={t('forgot.title')} onAction={() => navigation.replace('ForgotPassword')} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('reset.title')} subtitle={t('reset.subtitle')}>
      <InlineAlert message={formError} />
      <FormField control={control} name="newPassword" label={t('reset.newPasswordLabel')} hint={t('auth.passwordHint')} leftIcon="lock-closed-outline" secure autoComplete="new-password" textContentType="newPassword" testID="reset-password" />
      <FormField control={control} name="confirmPassword" label={t('auth.confirmPasswordLabel')} leftIcon="lock-closed-outline" secure autoComplete="new-password" textContentType="newPassword" onSubmitEditing={onSubmit} testID="reset-confirm" />
      <Button title={t('reset.save')} onPress={onSubmit} loading={formState.isSubmitting} testID="reset-submit" />
    </AuthLayout>
  );
}

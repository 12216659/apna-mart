// Shown instead of any role app while the account still has an admin-issued temporary password
// (user.mustChangePassword). The shopkeeper types the temporary password once more and picks their
// own; the backend rotates the session tokens and clears the flag, then RootNavigator moves on.
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AuthLayout, Button, FormField, InlineAlert, useToast } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { changePasswordSchema } from '../../validation/authSchemas';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';

const SERVER_FIELD_CODES = { INVALID_CURRENT_PASSWORD: { field: 'currentPassword', messageKey: 'changePassword.wrongCurrent' } };

export default function ChangePasswordScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { user, changePassword, logout } = useAuth();
  const [formError, setFormError] = useState('');
  const { control, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    mode: 'onTouched',
  });

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setFormError('');
    try {
      await changePassword({ currentPassword, newPassword });
      toast.show(t('changePassword.done'), 'success', 4000);
    } catch (e) {
      if (!applyServerErrors(e, setError, t, SERVER_FIELD_CODES)) setFormError(errorMessage(e, t));
    }
  });

  return (
    <AuthLayout title={t('changePassword.title')} subtitle={t('changePassword.subtitle', { username: user?.username ?? '' })}>
      <InlineAlert message={formError} />
      <FormField control={control} name="currentPassword" label={t('changePassword.temporary')} leftIcon="key-outline" secure autoComplete="current-password" textContentType="password" testID="changepw-current" />
      <FormField control={control} name="newPassword" label={t('reset.newPasswordLabel')} hint={t('auth.passwordHint')} leftIcon="lock-closed-outline" secure autoComplete="new-password" textContentType="newPassword" testID="changepw-new" />
      <FormField control={control} name="confirmPassword" label={t('auth.confirmPasswordLabel')} leftIcon="lock-closed-outline" secure autoComplete="new-password" textContentType="newPassword" onSubmitEditing={onSubmit} testID="changepw-confirm" />
      <Button title={t('reset.save')} onPress={onSubmit} loading={formState.isSubmitting} testID="changepw-submit" />
      <Button title={t('profile.logout')} variant="ghost" onPress={logout} testID="changepw-logout" />
    </AuthLayout>
  );
}

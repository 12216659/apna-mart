// Account changes that are confirmed with a code sent by SMS: a new mobile number, the first password
// of an account made with a phone code, and deleting the account. The backend owns every rule.
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, FormField, Header, InlineAlert, PhoneOtpPanel, Screen, useToast } from '../../../components/common';
import { useAuth } from '../../../context/AuthContext';
import usePhoneOtp from '../../../hooks/usePhoneOtp';
import * as userService from '../../../services/userService';
import { accountPasswordSchema, changePasswordSchema, phoneLoginSchema } from '../../../validation/authSchemas';
import { errorMessage } from '../../../utils/errorMessage';
import { toE164 } from '../../../utils/phone';
import { applyServerErrors } from '../../../utils/serverErrors';
import { colors, spacing } from '../../../theme';

/** Sends a code to the number already on the account. */
const codeFor = (purpose) => () => userService.requestAccountCode(purpose);

export function ChangePhoneScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { updateUser } = useAuth();
  const otp = usePhoneOtp('change_phone', userService.requestPhoneChange);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const { control, handleSubmit, setError } = useForm({ resolver: zodResolver(phoneLoginSchema), defaultValues: { phone: '' }, mode: 'onTouched' });

  const send = handleSubmit(async ({ phone }) => {
    setFormError('');
    try {
      await otp.send(toE164(phone));
    } catch (e) {
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });
  const confirm = async () => {
    setSaving(true);
    setFormError('');
    try {
      const { user } = await userService.confirmPhoneChange({ verificationId: otp.sent.verificationId, code: otp.code });
      updateUser(user);
      toast.show(t('account.phoneChanged'), 'success');
      navigation.goBack();
    } catch (e) {
      if (e?.code === 'PHONE_EXISTS') {
        otp.reset();
        setFormError(t('account.phoneInUse'));
      } else if (!otp.reject(e)) setFormError(errorMessage(e, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll>
      <Header title={t('account.changePhone')} back large={false} />
      <Card>
        <AppText variant="body" color={colors.textSecondary} style={styles.intro}>
          {t('account.changePhoneBody')}
        </AppText>
        <InlineAlert message={formError} />
        <FormField control={control} name="phone" label={t('account.newPhone')} prefix="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} editable={!otp.sent} testID="newphone-input" />
        <PhoneOtpPanel otp={otp} onResend={send} />
        {otp.sent ? (
          <>
            <Button title={t('account.confirmPhone')} onPress={confirm} loading={saving} disabled={!otp.complete} testID="newphone-confirm" />
            <Button title={t('account.otherNumber')} variant="ghost" onPress={otp.reset} disabled={saving} />
          </>
        ) : (
          <Button title={t('account.sendCode')} onPress={send} loading={otp.sending} testID="newphone-send" />
        )}
      </Card>
    </Screen>
  );
}

function ChangeForm({ onDone }) {
  const { t } = useTranslation();
  const { changePassword } = useAuth();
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
      onDone();
    } catch (e) {
      const known = { INVALID_CURRENT_PASSWORD: { field: 'currentPassword', messageKey: 'account.wrongPassword' } };
      if (!applyServerErrors(e, setError, t, known)) setFormError(errorMessage(e, t));
    }
  });
  return (
    <>
      <InlineAlert message={formError} />
      <FormField control={control} name="currentPassword" label={t('account.currentPassword')} leftIcon="key-outline" secure autoComplete="current-password" testID="password-current" />
      <NewPasswordFields control={control} />
      <Button title={t('reset.save')} onPress={onSubmit} loading={formState.isSubmitting} testID="password-save" />
    </>
  );
}

function FirstPasswordForm({ onDone }) {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const otp = usePhoneOtp('set_password', codeFor('set_password'));
  const [formError, setFormError] = useState('');
  const { control, handleSubmit, setError, formState } = useForm({ resolver: zodResolver(accountPasswordSchema), defaultValues: { newPassword: '', confirmPassword: '' }, mode: 'onTouched' });

  const send = async () => {
    setFormError('');
    await otp.send(user?.phone).catch((e) => setFormError(errorMessage(e, t)));
  };
  const onSubmit = handleSubmit(async ({ newPassword }) => {
    setFormError('');
    try {
      const data = await userService.setFirstPassword({ newPassword, verificationId: otp.sent.verificationId, code: otp.code });
      updateUser(data.user);
      onDone();
    } catch (e) {
      if (!otp.reject(e) && !applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });
  return (
    <>
      <AppText variant="body" color={colors.textSecondary} style={styles.intro}>
        {t('account.setPasswordBody', { phone: user?.phoneMasked ?? '' })}
      </AppText>
      <InlineAlert message={formError} />
      {otp.sent ? (
        <>
          <PhoneOtpPanel otp={otp} onResend={send} />
          <NewPasswordFields control={control} />
          <Button title={t('reset.save')} onPress={onSubmit} loading={formState.isSubmitting} disabled={!otp.complete} testID="password-save" />
        </>
      ) : (
        <Button title={t('account.sendCode')} onPress={send} loading={otp.sending} testID="password-send-code" />
      )}
    </>
  );
}

function NewPasswordFields({ control }) {
  const { t } = useTranslation();
  return (
    <>
      <FormField control={control} name="newPassword" label={t('reset.newPasswordLabel')} hint={t('auth.passwordHint')} leftIcon="lock-closed-outline" secure autoComplete="new-password" testID="password-new" />
      <FormField control={control} name="confirmPassword" label={t('auth.confirmPasswordLabel')} leftIcon="lock-closed-outline" secure autoComplete="new-password" testID="password-confirm" />
    </>
  );
}

export function AccountPasswordScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const [hadPassword] = useState(Boolean(user?.hasPassword)); // the form must not swap once saved
  const done = () => {
    toast.show(t('changePassword.done'), 'success');
    navigation.goBack();
  };
  return (
    <Screen scroll>
      <Header title={t(hadPassword ? 'account.changePassword' : 'account.setPassword')} back large={false} />
      <Card>{hadPassword ? <ChangeForm onDone={done} /> : <FirstPasswordForm onDone={done} />}</Card>
    </Screen>
  );
}

export function DeleteAccountScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { user, accountDeleted } = useAuth();
  const otp = usePhoneOtp('delete_account', codeFor('delete_account'));
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const failed = (e) => setFormError(e?.code === 'ACTIVE_ORDERS' ? t('account.deleteActiveOrders') : errorMessage(e, t));
  const send = async () => {
    setFormError('');
    await otp.send(user?.phone).catch(failed);
  };
  const remove = async () => {
    setDeleting(true);
    setFormError('');
    try {
      await userService.deleteAccount({ verificationId: otp.sent.verificationId, code: otp.code });
      toast.show(t('account.deleted'), 'success', 4000);
      await accountDeleted(); // RootNavigator returns to the auth stack
    } catch (e) {
      if (!otp.reject(e)) failed(e);
      setDeleting(false);
    }
  };

  return (
    <Screen scroll>
      <Header title={t('account.delete')} back large={false} />
      <Card>
        <InlineAlert tone="warning" message={t('account.deleteWarning')} />
        <AppText variant="body" color={colors.textSecondary} style={styles.intro}>
          {t('account.deleteBody', { phone: user?.phoneMasked ?? '' })}
        </AppText>
        <InlineAlert message={formError} />
        <PhoneOtpPanel otp={otp} onResend={send} />
        {otp.sent ? (
          <Button title={t('account.deleteConfirm')} variant="danger" onPress={remove} loading={deleting} disabled={!otp.complete} testID="delete-confirm" />
        ) : (
          <Button title={t('account.sendCode')} variant="outline" onPress={send} loading={otp.sending} testID="delete-send-code" />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginVertical: spacing.md },
});

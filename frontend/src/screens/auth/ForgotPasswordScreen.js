import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AuthLayout, Button, FormField, InlineAlert } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { forgotSchema } from '../../validation/authSchemas';
import { sanitizePhoneInput, toE164 } from '../../utils/phone';
import { errorMessage } from '../../utils/errorMessage';

export default function ForgotPasswordScreen({ navigation }) {
  const { t } = useTranslation();
  const { forgotPassword, setPendingVerification } = useAuth();
  const [formError, setFormError] = useState('');
  const { control, handleSubmit, formState } = useForm({ resolver: zodResolver(forgotSchema), defaultValues: { phone: '' }, mode: 'onTouched' });

  const onSubmit = handleSubmit(async ({ phone }) => {
    setFormError('');
    try {
      const otp = await forgotPassword(toE164(phone));
      setPendingVerification(otp, 'reset');
      navigation.navigate('OtpVerify');
    } catch (e) {
      setFormError(errorMessage(e, t));
    }
  });

  return (
    <AuthLayout title={t('forgot.title')} subtitle={t('forgot.subtitle')}>
      <InlineAlert message={formError} />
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
        onSubmitEditing={onSubmit}
        testID="forgot-phone"
      />
      <Button title={t('forgot.sendCode')} onPress={onSubmit} loading={formState.isSubmitting} testID="forgot-submit" />
    </AuthLayout>
  );
}

// Delivery partner registration (F8): account + vehicle → OTP → Pending approval.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, Chip, FormField, InlineAlert } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import * as deliveryService from '../../services/deliveryService';
import { NEEDS_NUMBER, VEHICLES, normaliseVehicleNumber, partnerRegisterSchema } from '../../validation/deliverySchemas';
import { sanitizePhoneInput, toE164 } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

const SERVER_FIELD_CODES = {
  USERNAME_TAKEN: { field: 'username', messageKey: 'auth.usernameTaken' },
  PHONE_EXISTS: { field: 'phone', messageKey: 'auth.phoneExists' },
};
const VEHICLE_ICONS = { bicycle: 'bicycle-outline', ebike: 'flash-outline', scooter: 'speedometer-outline', motorcycle: 'speedometer' };

export default function DeliveryRegisterScreen({ navigation }) {
  const { t } = useTranslation();
  const { setPendingVerification } = useAuth();
  const [formError, setFormError] = useState('');
  const { control, handleSubmit, setError, setValue, formState } = useForm({
    resolver: zodResolver(partnerRegisterSchema),
    defaultValues: { fullName: '', username: '', phone: '', password: '', confirmPassword: '', vehicleType: '', vehicleNumber: '' },
    mode: 'onTouched',
  });
  const vehicleType = useWatch({ control, name: 'vehicleType' });
  const needsNumber = NEEDS_NUMBER.includes(vehicleType);

  const onSubmit = handleSubmit(async (v) => {
    setFormError('');
    try {
      const otp = await deliveryService.registerPartner({
        fullName: v.fullName,
        username: v.username,
        phone: toE164(v.phone),
        password: v.password,
        vehicle: { type: v.vehicleType, number: needsNumber ? v.vehicleNumber.replace(/\s/g, '') : undefined },
      });
      setPendingVerification(otp, 'signup');
      navigation.navigate('OtpVerify');
    } catch (e) {
      if (!applyServerErrors(e, setError, t, SERVER_FIELD_CODES)) setFormError(errorMessage(e, t));
    }
  });

  return (
    <AuthLayout title={t('rider.reg.title')} subtitle={t('rider.reg.subtitle')}>
      <InlineAlert message={formError} />
      <AppText variant="h3" style={styles.section}>
        {t('shop.reg.aboutYou')}
      </AppText>
      <FormField control={control} name="fullName" label={t('auth.fullNameLabel')} placeholder={t('rider.reg.namePlaceholder')} leftIcon="person-outline" testID="riderreg-name" />
      <FormField
        control={control}
        name="username"
        label={t('auth.usernameLabel')}
        placeholder={t('auth.usernamePlaceholder')}
        leftIcon="at-outline"
        autoCapitalize="none"
        autoCorrect={false}
        transform={(x) => x.toLowerCase().replace(/\s/g, '')}
        testID="riderreg-username"
      />
      <FormField control={control} name="phone" label={t('auth.phoneLabel')} placeholder={t('auth.phonePlaceholder')} prefix="+91" keyboardType="phone-pad" transform={sanitizePhoneInput} testID="riderreg-phone" />
      <FormField control={control} name="password" label={t('auth.passwordLabel')} hint={t('auth.passwordHint')} leftIcon="lock-closed-outline" secure testID="riderreg-password" />
      <FormField control={control} name="confirmPassword" label={t('auth.confirmPasswordLabel')} leftIcon="lock-closed-outline" secure testID="riderreg-confirm" />

      <AppText variant="h3" style={styles.section}>
        {t('rider.reg.yourVehicle')}
      </AppText>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {VEHICLES.map((v) => (
          <Chip key={v} label={t(`rider.vehicles.${v}`)} icon={VEHICLE_ICONS[v]} selected={vehicleType === v} onPress={() => setValue('vehicleType', v, { shouldValidate: true })} testID={`riderreg-vehicle-${v}`} />
        ))}
      </View>
      {formState.errors.vehicleType ? (
        <AppText variant="caption" color={colors.danger} style={styles.error}>
          {t(formState.errors.vehicleType.message)}
        </AppText>
      ) : null}
      {needsNumber ? (
        <FormField
          control={control}
          name="vehicleNumber"
          label={t('rider.reg.vehicleNumber')}
          placeholder="TS09AB1234"
          autoCapitalize="characters"
          autoCorrect={false}
          transform={normaliseVehicleNumber}
          testID="riderreg-number"
        />
      ) : null}

      <InlineAlert tone="info" message={t('rider.reg.reviewNote')} style={styles.note} />
      <Button title={t('common.continue')} onPress={onSubmit} loading={formState.isSubmitting} testID="riderreg-submit" />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.md, marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  error: { marginTop: -spacing.md, marginBottom: spacing.lg },
  note: { marginBottom: spacing.lg },
});

// Shopkeeper registration (F7): owner account + store details + store pin on the map →
// OTP → Pending approval (an admin reviews the store; the 500 m rule uses the pinned point).
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, Chip, FormField, InlineAlert } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from '../../context/LocationContext';
import * as shopService from '../../services/shopService';
import { SHOP_CATEGORIES, shopRegisterSchema } from '../../validation/shopSchemas';
import { sanitizePhoneInput, toE164 } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, radius, spacing } from '../../theme';

const SERVER_FIELD_CODES = {
  USERNAME_TAKEN: { field: 'username', messageKey: 'auth.usernameTaken' },
  PHONE_EXISTS: { field: 'phone', messageKey: 'auth.phoneExists' },
};

export default function ShopkeeperRegisterScreen({ navigation }) {
  const { t } = useTranslation();
  const { setPendingVerification } = useAuth();
  const { draftPick, setDraftPick } = useLocation();
  const [formError, setFormError] = useState('');
  const [pinError, setPinError] = useState(false);
  const pin = draftPick && Number.isFinite(draftPick.latitude) ? draftPick : null;

  const { control, handleSubmit, setError, setValue, formState } = useForm({
    resolver: zodResolver(shopRegisterSchema),
    defaultValues: { fullName: '', username: '', phone: '', password: '', confirmPassword: '', storeName: '', storeCategory: '', storeAddress: '' },
    mode: 'onTouched',
  });
  const category = useWatch({ control, name: 'storeCategory' });

  const openPin = () => {
    setPinError(false);
    navigation.navigate('LocationPicker', { mode: 'pin' });
  };

  const onSubmit = handleSubmit(async (v) => {
    setFormError('');
    if (!pin) {
      setPinError(true);
      return;
    }
    try {
      const otp = await shopService.registerShop({
        fullName: v.fullName,
        username: v.username,
        phone: toE164(v.phone),
        password: v.password,
        store: { name: v.storeName, category: v.storeCategory, address: v.storeAddress, latitude: pin.latitude, longitude: pin.longitude },
      });
      setDraftPick(null);
      setPendingVerification(otp, 'signup');
      navigation.navigate('OtpVerify');
    } catch (e) {
      if (e?.fieldErrors?.storeLocation) setPinError(true);
      if (!applyServerErrors(e, setError, t, SERVER_FIELD_CODES)) setFormError(errorMessage(e, t));
    }
  });

  return (
    <AuthLayout title={t('shop.reg.title')} subtitle={t('shop.reg.subtitle')}>
      <InlineAlert message={formError} />

      <AppText variant="h3" style={styles.section}>
        {t('shop.reg.aboutYou')}
      </AppText>
      <FormField control={control} name="fullName" label={t('auth.fullNameLabel')} placeholder={t('auth.fullNamePlaceholder')} leftIcon="person-outline" testID="shopreg-name" />
      <FormField
        control={control}
        name="username"
        label={t('auth.usernameLabel')}
        placeholder={t('auth.usernamePlaceholder')}
        leftIcon="at-outline"
        autoCapitalize="none"
        autoCorrect={false}
        transform={(x) => x.toLowerCase().replace(/\s/g, '')}
        testID="shopreg-username"
      />
      <FormField control={control} name="phone" label={t('auth.phoneLabel')} placeholder={t('auth.phonePlaceholder')} prefix="+91" keyboardType="phone-pad" transform={sanitizePhoneInput} testID="shopreg-phone" />
      <FormField control={control} name="password" label={t('auth.passwordLabel')} hint={t('auth.passwordHint')} leftIcon="lock-closed-outline" secure testID="shopreg-password" />
      <FormField control={control} name="confirmPassword" label={t('auth.confirmPasswordLabel')} leftIcon="lock-closed-outline" secure testID="shopreg-confirm" />

      <AppText variant="h3" style={styles.section}>
        {t('shop.reg.yourStore')}
      </AppText>
      <FormField control={control} name="storeName" label={t('shop.reg.storeName')} placeholder={t('shop.reg.storeNamePlaceholder')} leftIcon="storefront-outline" testID="shopreg-store" />

      <AppText variant="label" style={styles.label}>
        {t('shop.reg.storeType')}
      </AppText>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {SHOP_CATEGORIES.map((c) => (
          <Chip key={c} label={t(`shop.categories.${c}`)} selected={category === c} onPress={() => setValue('storeCategory', c, { shouldValidate: true })} testID={`shopreg-cat-${c}`} />
        ))}
      </View>
      {formState.errors.storeCategory ? (
        <AppText variant="caption" color={colors.danger} style={styles.error}>
          {t(formState.errors.storeCategory.message)}
        </AppText>
      ) : null}

      <FormField control={control} name="storeAddress" label={t('shop.reg.storeAddress')} placeholder={t('shop.reg.storeAddressPlaceholder')} multiline testID="shopreg-address" />

      <AppText variant="label" style={styles.label}>
        {t('shop.reg.storeLocation')}
      </AppText>
      <Pressable onPress={openPin} accessibilityRole="button" style={[styles.pin, pinError && styles.pinError]} testID="shopreg-pin">
        <Ionicons name={pin ? 'location' : 'map-outline'} size={22} color={colors.primary} />
        <View style={styles.flex}>
          <AppText variant="bodyMedium">{pin ? pin.place?.name || t('shop.reg.pinned') : t('shop.reg.pinOnMap')}</AppText>
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
            {pin ? pin.place?.label || `${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}` : t('shop.reg.pinHint')}
          </AppText>
        </View>
        <AppText variant="label" color={colors.primary}>
          {pin ? t('shop.reg.change') : t('shop.reg.pin')}
        </AppText>
      </Pressable>
      {pinError ? (
        <AppText variant="caption" color={colors.danger} style={styles.error}>
          {t('shop.v.storeLocation')}
        </AppText>
      ) : null}

      <InlineAlert tone="info" message={t('shop.reg.reviewNote')} style={styles.note} />
      <Button title={t('common.continue')} onPress={onSubmit} loading={formState.isSubmitting} testID="shopreg-submit" />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.md, marginBottom: spacing.md },
  label: { marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  error: { marginTop: -spacing.md, marginBottom: spacing.lg },
  flex: { flex: 1 },
  pin: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.lg },
  pinError: { borderColor: colors.danger },
  note: { marginBottom: spacing.lg },
});

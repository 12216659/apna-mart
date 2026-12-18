// Store application: owner details + store details + store pin + service range → OTP on the
// owner's number → application submitted (status PENDING). The applicant never picks a username or
// password: an Apna Mart admin allocates the username and the backend sends a temporary password.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, Chip, FormField, InlineAlert, SelectField } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from '../../context/LocationContext';
import * as shopService from '../../services/shopService';
import { applicationCity, CITY_OTHER, REG_LIMITS, SHOP_CATEGORIES, shopApplicationSchema } from '../../validation/shopSchemas';
import { citiesOf, INDIAN_STATES } from '../../utils/indianPlaces';
import { sanitizePhoneInput, toE164 } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { formatRange } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

const SERVER_FIELD_CODES = {
  PHONE_EXISTS: { field: 'phone', messageKey: 'shop.reg.phoneExists' },
  APPLICATION_EXISTS: { field: 'phone', messageKey: 'shop.reg.alreadyApplied' },
};
// Server field names → form field names.
const FIELD_ALIASES = { serviceRadius: 'serviceRadiusMetres' };
const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s, label: s }));

function FieldError({ message }) {
  const { t } = useTranslation();
  if (!message) return null;
  return (
    <AppText variant="caption" color={colors.danger} style={styles.error}>
      {t(message, { defaultValue: message })}
    </AppText>
  );
}

export default function ShopkeeperRegisterScreen({ navigation }) {
  const { t } = useTranslation();
  const { setPendingVerification } = useAuth();
  const { draftPick, setDraftPick } = useLocation();
  const [formError, setFormError] = useState('');
  const [pinError, setPinError] = useState(false);
  const pin = draftPick && Number.isFinite(draftPick.latitude) ? draftPick : null;
  const ranges = useQuery({ queryKey: ['shop', 'serviceRangeOptions'], queryFn: ({ signal }) => shopService.getServiceRangeOptions({ signal }), staleTime: 5 * 60_000 });

  const { control, handleSubmit, setError, setValue, clearErrors, formState } = useForm({
    resolver: zodResolver(shopApplicationSchema),
    defaultValues: { fullName: '', phone: '', email: '', storeName: '', storeCategories: [], state: '', city: '', cityName: '', area: '', pincode: '', addressLine1: '', addressLine2: '', serviceRadiusMetres: undefined, gstin: '', fssai: '' },
    mode: 'onTouched',
  });
  const categories = useWatch({ control, name: 'storeCategories' });
  const radiusM = useWatch({ control, name: 'serviceRadiusMetres' });
  const state = useWatch({ control, name: 'state' });
  const city = useWatch({ control, name: 'city' });
  const cityOptions = useMemo(() => citiesOf(state).map((c) => ({ value: c, label: c })), [state]);

  const toggleCategory = (c) => {
    const next = categories.includes(c) ? categories.filter((x) => x !== c) : [...categories, c];
    setValue('storeCategories', next, { shouldValidate: true, shouldTouch: true });
  };
  const chooseState = (s) => {
    if (s === state) return;
    setValue('state', s, { shouldValidate: true, shouldTouch: true });
    setValue('city', ''); // the old city belongs to the old state
    setValue('cityName', '');
    clearErrors(['city', 'cityName']);
  };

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
      const otp = await shopService.submitApplication({
        fullName: v.fullName,
        phone: toE164(v.phone),
        email: v.email,
        store: {
          name: v.storeName,
          categories: v.storeCategories,
          state: v.state,
          city: applicationCity(v),
          area: v.area,
          addressLine1: v.addressLine1,
          addressLine2: v.addressLine2 || undefined,
          pincode: v.pincode,
          latitude: pin.latitude,
          longitude: pin.longitude,
          serviceRadiusMetres: v.serviceRadiusMetres,
        },
        business: { gstin: v.gstin || undefined, fssai: v.fssai || undefined },
      });
      setDraftPick(null);
      setPendingVerification(otp, 'application');
      navigation.navigate('OtpVerify');
    } catch (e) {
      if (e?.fieldErrors?.storeLocation) setPinError(true);
      if (e?.fieldErrors) Object.entries(FIELD_ALIASES).forEach(([from, to]) => e.fieldErrors[from] && setError(to, { message: e.fieldErrors[from] }));
      // A typed city comes back as `city`; show it on the box the seller typed in.
      if (e?.fieldErrors?.city && city === CITY_OTHER) setError('cityName', { message: e.fieldErrors.city });
      if (!applyServerErrors(e, setError, t, SERVER_FIELD_CODES)) setFormError(errorMessage(e, t));
    }
  });

  const options = ranges.data?.options ?? [];

  return (
    <AuthLayout title={t('shop.reg.title')} subtitle={t('shop.reg.subtitleApply')}>
      <InlineAlert message={formError} />

      <AppText variant="h3" style={styles.section}>
        {t('shop.reg.aboutYou')}
      </AppText>
      <FormField control={control} name="fullName" label={t('auth.fullNameLabel')} placeholder={t('auth.fullNamePlaceholder')} leftIcon="person-outline" maxLength={REG_LIMITS.fullName} testID="shopreg-name" />
      <FormField control={control} name="phone" label={t('auth.phoneLabel')} placeholder={t('auth.phonePlaceholder')} prefix="+91" keyboardType="phone-pad" transform={sanitizePhoneInput} testID="shopreg-phone" />
      <FormField
        control={control}
        name="email"
        label={t('shop.reg.emailOptional')}
        placeholder={t('shop.reg.emailPlaceholder')}
        leftIcon="mail-outline"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        testID="shopreg-email"
      />

      <AppText variant="h3" style={styles.section}>
        {t('shop.reg.yourStore')}
      </AppText>
      <FormField control={control} name="storeName" label={t('shop.reg.storeName')} placeholder={t('shop.reg.storeNamePlaceholder')} leftIcon="storefront-outline" maxLength={REG_LIMITS.storeName} testID="shopreg-store" />

      <AppText variant="label" style={styles.labelTight}>
        {t('shop.reg.storeType')}
      </AppText>
      <AppText variant="caption" color={colors.textSecondary} style={styles.label}>
        {categories.length ? t('shop.reg.storeTypesChosen', { count: categories.length }) : t('shop.reg.storeTypesHint')}
      </AppText>
      <View style={styles.chips}>
        {SHOP_CATEGORIES.map((c) => (
          <Chip key={c} label={t(`shop.categories.${c}`)} icon={categories.includes(c) ? 'checkmark' : undefined} selected={categories.includes(c)} onPress={() => toggleCategory(c)} testID={`shopreg-cat-${c}`} />
        ))}
      </View>
      <FieldError message={formState.errors.storeCategories?.message} />

      <AppText variant="h3" style={styles.section}>
        {t('shop.reg.storeAddress')}
      </AppText>
      <Controller
        control={control}
        name="state"
        render={({ field: { onBlur }, fieldState: { error } }) => (
          <SelectField
            label={t('shop.reg.state')}
            value={state}
            options={STATE_OPTIONS}
            onSelect={chooseState}
            onClose={onBlur}
            placeholder={t('shop.reg.statePlaceholder')}
            searchPlaceholder={t('shop.reg.searchState')}
            error={error?.message ? t(error.message, { defaultValue: error.message }) : undefined}
            testID="shopreg-state"
          />
        )}
      />
      <Controller
        control={control}
        name="city"
        render={({ field: { onBlur }, fieldState: { error } }) => (
          <SelectField
            label={t('shop.reg.city')}
            value={city}
            options={cityOptions}
            onSelect={(c) => {
              setValue('city', c, { shouldValidate: true, shouldTouch: true });
              if (c !== CITY_OTHER) setValue('cityName', '');
            }}
            onClose={onBlur}
            disabled={!state}
            placeholder={state ? t('shop.reg.cityPlaceholder') : t('shop.reg.chooseStateFirst')}
            searchPlaceholder={t('shop.reg.searchCity')}
            footerOption={{ value: CITY_OTHER, label: t('shop.reg.cityNotListed'), icon: 'create-outline' }}
            error={error?.message ? t(error.message, { defaultValue: error.message }) : undefined}
            testID="shopreg-city"
          />
        )}
      />
      {city === CITY_OTHER ? (
        <FormField control={control} name="cityName" label={t('shop.reg.cityName')} placeholder={t('shop.reg.cityNamePlaceholder')} maxLength={REG_LIMITS.cityName} testID="shopreg-city-name" />
      ) : null}
      <View style={styles.row}>
        <View style={styles.wide}>
          <FormField control={control} name="area" label={t('shop.reg.area')} placeholder={t('shop.reg.areaPlaceholder')} maxLength={REG_LIMITS.area} testID="shopreg-area" />
        </View>
        <View style={styles.narrow}>
          <FormField control={control} name="pincode" label={t('shop.reg.pincode')} placeholder="500001" keyboardType="number-pad" maxLength={6} transform={(x) => x.replace(/\D/g, '')} testID="shopreg-pincode" />
        </View>
      </View>
      <FormField control={control} name="addressLine1" label={t('shop.reg.addressLine1')} placeholder={t('shop.reg.addressLine1Placeholder')} maxLength={REG_LIMITS.addressLine} testID="shopreg-line1" />
      <FormField control={control} name="addressLine2" label={t('shop.reg.addressLine2Optional')} placeholder={t('shop.reg.addressLine2Placeholder')} maxLength={REG_LIMITS.addressLine} testID="shopreg-line2" />


      <AppText variant="label" style={styles.label}>
        {t('shop.reg.storeLocation')}
      </AppText>
      <Pressable onPress={openPin} accessibilityRole="button" style={[styles.pin, pinError && styles.pinError]} testID="shopreg-pin">
        <Ionicons name={pin ? 'location' : 'map-outline'} size={22} color={colors.primary} />
        <View style={styles.flex}>
          <AppText variant="bodyMedium">{pin ? pin.place?.name || t('shop.reg.pinned') : t('shop.reg.pinOnMap')}</AppText>
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
            {pin ? pin.place?.label || `${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}` : t('shop.reg.pinHintRange')}
          </AppText>
        </View>
        <AppText variant="label" color={colors.primary}>
          {pin ? t('shop.reg.change') : t('shop.reg.pin')}
        </AppText>
      </Pressable>
      {pinError ? <FieldError message="shop.v.storeLocation" /> : null}

      <AppText variant="label" style={styles.labelTight}>
        {t('shop.reg.serviceRange')}
      </AppText>
      <AppText variant="caption" color={colors.textSecondary} style={styles.label}>
        {t('shop.reg.serviceRangeHint')}
      </AppText>
      {ranges.error ? <InlineAlert message={errorMessage(ranges.error, t)} /> : null}
      <View style={styles.chips} accessibilityRole="radiogroup">
        {options.map((o) => (
          <Chip
            key={o.metres}
            label={formatRange(o.metres)}
            selected={radiusM === o.metres}
            disabled={!o.allowed}
            onPress={() => o.allowed && setValue('serviceRadiusMetres', o.metres, { shouldValidate: true })}
            testID={`shopreg-range-${o.metres}`}
          />
        ))}
      </View>
      {ranges.data && options.some((o) => !o.allowed) ? (
        <AppText variant="caption" color={colors.textMuted} style={styles.label}>
          {t('shop.reg.serviceRangeCap', { max: formatRange(ranges.data.maxMetres) })}
        </AppText>
      ) : null}
      <FieldError message={formState.errors.serviceRadiusMetres?.message} />

      <AppText variant="h3" style={styles.section}>
        {t('shop.reg.business')}
      </AppText>
      <FormField control={control} name="gstin" label={t('shop.reg.gstinOptional')} placeholder="22AAAAA0000A1ZC" autoCapitalize="characters" maxLength={15} testID="shopreg-gstin" />
      <FormField control={control} name="fssai" label={t('shop.reg.fssaiOptional')} placeholder={t('shop.reg.fssaiPlaceholder')} keyboardType="number-pad" maxLength={14} transform={(x) => x.replace(/\D/g, '')} testID="shopreg-fssai" />

      <InlineAlert tone="info" message={t('shop.reg.reviewNoteApply')} style={styles.note} />
      <Button title={t('shop.reg.submitApplication')} onPress={onSubmit} loading={formState.isSubmitting} testID="shopreg-submit" />
      <Pressable onPress={() => navigation.navigate('ShopApplicationStatus')} hitSlop={10} accessibilityRole="link" style={styles.statusLink} testID="shopreg-check-status">
        <AppText variant="bodyMedium" color={colors.primary} align="center">
          {t('shop.app.checkStatusLink')}
        </AppText>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.md, marginBottom: spacing.md },
  label: { marginBottom: spacing.sm },
  labelTight: { marginBottom: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  error: { marginTop: -spacing.md, marginBottom: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  wide: { flex: 3 },
  narrow: { flex: 2 },
  pin: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.lg },
  pinError: { borderColor: colors.danger },
  note: { marginBottom: spacing.lg },
  statusLink: { alignSelf: 'center', marginTop: spacing.lg },
});

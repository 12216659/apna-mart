// Add / edit an address. Coordinates come from the map picker (draft pick) or the saved address;
// empty fields are pre-filled from reverse geocoding. The backend's serviceability result is shown.
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, Card, Chip, FormField, InlineAlert, useToast } from '../../../components/common';
import { useLocation } from '../../../context/LocationContext';
import { useAddresses, useAddressMutations, useServiceability } from '../../../hooks/useLocationData';
import { addressSchema } from '../../../validation/addressSchemas';
import { applyServerErrors } from '../../../utils/serverErrors';
import { errorMessage } from '../../../utils/errorMessage';
import { colors, spacing } from '../../../theme';

const TYPES = ['home', 'work', 'other'];
const PREFILL = ['house', 'street', 'area', 'city', 'state', 'postalCode'];

export default function AddressFormScreen({ navigation, route }) {
  const id = route.params?.id;
  const { t } = useTranslation();
  const toast = useToast();
  const { draftPick, setDraftPick } = useLocation();
  const addresses = useAddresses();
  const { save } = useAddressMutations();
  const existing = id ? addresses.data?.find((a) => a.id === id) : null;

  // The map pick (new address or "Change on map") wins; otherwise the saved coordinates.
  const coords = draftPick
    ? { latitude: draftPick.latitude, longitude: draftPick.longitude }
    : existing
      ? { latitude: existing.latitude, longitude: existing.longitude }
      : null;
  const [formError, setFormError] = useState('');
  const serviceability = useServiceability(coords);

  const { control, handleSubmit, setError, setValue, getValues, reset, formState } = useForm({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      type: existing?.type || 'home',
      house: existing?.house || '',
      street: existing?.street || draftPick?.place?.street || '',
      area: existing?.area || draftPick?.place?.area || '',
      city: existing?.city || draftPick?.place?.city || '',
      state: existing?.state || draftPick?.place?.state || '',
      postalCode: existing?.postalCode || draftPick?.place?.postalCode || '',
      landmark: existing?.landmark || '',
    },
    mode: 'onTouched',
  });

  // Edit mode: the list may load after mount.
  const loadedExisting = useRef(Boolean(existing));
  useEffect(() => {
    if (existing && !loadedExisting.current) {
      loadedExisting.current = true;
      reset({ ...getValues(), ...existing, street: existing.street || '', landmark: existing.landmark || '' });
    }
  }, [existing, reset, getValues]);

  // Returning from "Change on map": take the new point and fill only empty fields.
  const seenPick = useRef(draftPick?.at);
  useEffect(() => {
    if (!draftPick || draftPick.at === seenPick.current) return;
    seenPick.current = draftPick.at;
    PREFILL.forEach((k) => {
      if (!getValues(k) && draftPick.place?.[k]) setValue(k, draftPick.place[k], { shouldValidate: true });
    });
  }, [draftPick, getValues, setValue]);

  const changeOnMap = () => {
    setDraftPick(coords);
    navigation.navigate('LocationPicker', { mode: 'address' });
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    if (!coords) {
      setFormError(t('address.pickOnMapFirst'));
      return;
    }
    try {
      await save.mutateAsync({ id, ...values, latitude: coords.latitude, longitude: coords.longitude });
      setDraftPick(null);
      toast.show(t('address.saved'), 'success');
      navigation.goBack();
    } catch (e) {
      if (e?.fieldErrors?.latitude) setFormError(t('address.pickOnMapFirst'));
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });

  const s = serviceability.data;

  return (
    <AuthLayout brand={false} title={id ? t('address.formTitleEdit') : t('address.formTitleNew')}>
      <InlineAlert message={formError} />

      <Card style={styles.pinCard}>
        <View style={styles.pinRow}>
          <Ionicons name="location" size={22} color={colors.primary} />
          <View style={styles.flex}>
            <AppText variant="label" color={colors.textSecondary}>
              {t('address.pinnedAt')}
            </AppText>
            <AppText variant="bodyMedium" numberOfLines={2}>
              {coords ? draftPick?.place?.label || [existing?.area, existing?.city].filter(Boolean).join(', ') || `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}` : t('address.pickOnMapFirst')}
            </AppText>
          </View>
        </View>
        {coords ? (
          <View style={styles.service}>
            {serviceability.isLoading ? (
              <Chip label={t('location.checking')} icon="time-outline" />
            ) : s ? (
              s.serviceable ? (
                <Chip label={t('location.serviceable', { count: s.storeCount })} tone="primary" icon="storefront-outline" />
              ) : (
                <Chip label={t('location.notServiceable')} tone="accent" icon="information-circle-outline" />
              )
            ) : serviceability.isError ? (
              <Chip label={t('location.serviceabilityError')} tone="danger" />
            ) : null}
          </View>
        ) : null}
        <Button title={t('address.changeOnMap')} variant="secondary" size="sm" icon="map-outline" fullWidth={false} onPress={changeOnMap} style={styles.mapBtn} />
      </Card>

      <AppText variant="label" style={styles.typeLabel}>
        {t('address.saveAs')}
      </AppText>
      <Controller
        control={control}
        name="type"
        render={({ field: { value, onChange } }) => (
          <View style={styles.types} accessibilityRole="radiogroup">
            {TYPES.map((type) => (
              <Chip key={type} label={t(`address.types.${type}`)} selected={value === type} onPress={() => onChange(type)} testID={`address-type-${type}`} />
            ))}
          </View>
        )}
      />

      <FormField control={control} name="house" label={t('address.house')} testID="address-house" />
      <FormField control={control} name="street" label={t('address.street')} testID="address-street" />
      <FormField control={control} name="area" label={t('address.area')} testID="address-area" />
      <View style={styles.twoCol}>
        <FormField control={control} name="city" label={t('address.city')} style={styles.flex} testID="address-city" />
        <FormField control={control} name="state" label={t('address.state')} style={styles.flex} testID="address-state" />
      </View>
      <FormField control={control} name="postalCode" label={t('address.postalCode')} keyboardType="number-pad" maxLength={6} transform={(v) => v.replace(/\D/g, '')} testID="address-pin" />
      <FormField control={control} name="landmark" label={t('address.landmark')} testID="address-landmark" />

      <Button title={t('address.save')} onPress={onSubmit} loading={formState.isSubmitting || save.isPending} testID="address-save" />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  pinCard: { marginBottom: spacing.xl },
  pinRow: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  service: { flexDirection: 'row', marginTop: spacing.md },
  mapBtn: { marginTop: spacing.md },
  typeLabel: { marginBottom: spacing.sm },
  types: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl },
  twoCol: { flexDirection: 'row', gap: spacing.md },
});

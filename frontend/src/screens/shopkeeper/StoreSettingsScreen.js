// Store settings (F7): name, phone, minimum order, weekly hours, home delivery (fee, text) and
// store pickup (instructions). Address / map location are read-only: moving a store changes which
// customers it serves, so it goes through admin re-approval. The service range is changed by
// request (ServiceRangeCard → admin approval).
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, ErrorState, FormField, Header, InlineAlert, Input, Screen, SectionHeader, Skeleton, useToast } from '../../components/common';
import ServiceRangeCard from '../../components/shop/ServiceRangeCard';
import { useShopMutations, useShopStore } from '../../hooks/useShop';
import { storeSettingsSchema } from '../../validation/shopSchemas';
import { sanitizePhoneInput, toE164 } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, radius, spacing } from '../../theme';

const local10 = (e164) => (e164 ? String(e164).replace(/^\+91/, '') : '');

export const toSettingsForm = (s) => ({
  name: s.name,
  phone: local10(s.phone),
  minOrderAmount: String(s.minOrderAmount ?? 0),
  hours: s.hours.map((h) => ({ day: h.day, open: h.open, close: h.close, closed: Boolean(h.closed) })),
  deliveryAvailable: Boolean(s.delivery?.available),
  deliveryFee: String(s.delivery?.fee ?? 0),
  deliveryDescription: s.delivery?.description || '',
  pickupAvailable: Boolean(s.pickup?.available),
  pickupInstructions: s.pickup?.instructions || '',
});

export const toStorePatch = (v) => ({
  name: v.name,
  phone: v.phone ? toE164(v.phone) : null,
  minOrderAmount: v.minOrderAmount,
  hours: v.hours,
  delivery: { available: v.deliveryAvailable, fee: v.deliveryFee, description: v.deliveryDescription },
  pickup: { available: v.pickupAvailable, instructions: v.pickupInstructions },
});

function ToggleRow({ control, name, label, hint }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange } }) => (
        <View style={styles.toggle}>
          <View style={styles.flex}>
            <AppText variant="bodyMedium">{label}</AppText>
            {hint ? (
              <AppText variant="caption" color={colors.textSecondary}>
                {hint}
              </AppText>
            ) : null}
          </View>
          <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.border }} thumbColor={colors.surface} activeThumbColor={colors.surface} accessibilityLabel={label} />
        </View>
      )}
    />
  );
}

export default function StoreSettingsScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const store = useShopStore();
  const { updateStore } = useShopMutations();
  const [formError, setFormError] = useState('');
  const s = store.data;

  const { control, handleSubmit, reset, setError, formState } = useForm({ resolver: zodResolver(storeSettingsSchema), mode: 'onTouched' });
  const { fields } = useFieldArray({ control, name: 'hours' });
  const deliveryOn = useWatch({ control, name: 'deliveryAvailable' });
  const pickupOn = useWatch({ control, name: 'pickupAvailable' });
  const hours = useWatch({ control, name: 'hours' });

  useEffect(() => {
    if (s) reset(toSettingsForm(s));
  }, [s, reset]);

  const onSubmit = handleSubmit(async (v) => {
    setFormError('');
    try {
      await updateStore.mutateAsync(toStorePatch(v));
      toast.show(t('shop.settings.saved'), 'success');
      navigation.goBack();
    } catch (e) {
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
      else setFormError(e?.message || '');
    }
  });

  if (store.isLoading || (s && !hours)) {
    return (
      <Screen>
        <Header title={t('shop.settings.title')} back />
        <Skeleton height={300} borderRadius={radius.lg} />
      </Screen>
    );
  }
  if (store.error) {
    return (
      <Screen>
        <Header title={t('shop.settings.title')} back />
        <ErrorState error={store.error} onRetry={store.refetch} />
      </Screen>
    );
  }

  const err = (k) => formState.errors[k]?.message;

  return (
    <Screen scroll>
      <Header title={t('shop.settings.title')} back />
      <InlineAlert message={formError} />

      <SectionHeader title={t('shop.settings.profile')} />
      <FormField control={control} name="name" label={t('shop.reg.storeName')} testID="ss-name" />
      <FormField control={control} name="phone" label={t('shop.settings.phone')} prefix="+91" keyboardType="phone-pad" transform={sanitizePhoneInput} placeholder={t('shop.form.optional')} testID="ss-phone" />
      <Card style={styles.readonly}>
        <AppText variant="label" color={colors.textSecondary}>
          {t('shop.reg.storeAddress')}
        </AppText>
        <AppText variant="bodySm">{s.address}</AppText>
        <AppText variant="caption" color={colors.textSecondary} style={styles.gapXs}>
          {t('shop.settings.addressLocked')}
        </AppText>
      </Card>
      <ServiceRangeCard store={s} />
      <FormField control={control} name="minOrderAmount" label={t('shop.settings.minOrder')} prefix="₹" keyboardType="number-pad" testID="ss-min" />

      <SectionHeader title={t('shop.settings.hours')} />
      <Card padded={false}>
        {fields.map((f, i) => {
          const closed = hours?.[i]?.closed;
          return (
            <View key={f.id} style={[styles.dayRow, i > 0 && styles.divider]}>
              <AppText variant="bodyMedium" style={styles.day}>
                {t(`shop.settings.days.${f.day}`)}
              </AppText>
              {closed ? (
                <AppText variant="bodySm" color={colors.textSecondary} style={styles.flex}>
                  {t('shop.settings.closedDay')}
                </AppText>
              ) : (
                <View style={[styles.flex, styles.times]}>
                  <Controller control={control} name={`hours.${i}.open`} render={({ field }) => <Input value={field.value} onChangeText={field.onChange} style={styles.time} maxLength={5} accessibilityLabel={t('shop.settings.opensAt')} />} />
                  <AppText variant="caption" color={colors.textSecondary}>
                    –
                  </AppText>
                  <Controller control={control} name={`hours.${i}.close`} render={({ field }) => <Input value={field.value} onChangeText={field.onChange} style={styles.time} maxLength={5} accessibilityLabel={t('shop.settings.closesAt')} />} />
                </View>
              )}
              <Controller
                control={control}
                name={`hours.${i}.closed`}
                render={({ field }) => (
                  <Pressable onPress={() => field.onChange(!field.value)} accessibilityRole="switch" accessibilityState={{ checked: !field.value }} hitSlop={8}>
                    <AppText variant="label" color={colors.primary}>
                      {field.value ? t('shop.settings.open') : t('shop.settings.close')}
                    </AppText>
                  </Pressable>
                )}
              />
            </View>
          );
        })}
      </Card>
      {err('hours') || formState.errors.hours?.root?.message ? (
        <AppText variant="caption" color={colors.danger} style={styles.gapXs}>
          {t(err('hours') || formState.errors.hours.root.message, { defaultValue: err('hours') })}
        </AppText>
      ) : null}
      <AppText variant="caption" color={colors.textSecondary} style={styles.gapXs}>
        {t('shop.settings.timeHint')}
      </AppText>

      <SectionHeader title={t('shop.settings.fulfilment')} />
      <Card>
        <ToggleRow control={control} name="deliveryAvailable" label={t('store.delivery')} hint={t('shop.settings.deliveryHint')} />
        {deliveryOn ? (
          <>
            <FormField control={control} name="deliveryFee" label={t('shop.settings.deliveryFee')} prefix="₹" keyboardType="number-pad" hint={t('shop.settings.deliveryFeeHint')} testID="ss-fee" />
            <FormField control={control} name="deliveryDescription" label={t('shop.settings.deliveryDescription')} placeholder={t('shop.settings.deliveryDescriptionPlaceholder')} testID="ss-delivery-desc" />
          </>
        ) : null}
        <ToggleRow control={control} name="pickupAvailable" label={t('store.pickup')} hint={t('shop.settings.pickupHint')} />
        {pickupOn ? <FormField control={control} name="pickupInstructions" label={t('store.pickupInstructions')} placeholder={t('shop.settings.pickupPlaceholder')} multiline testID="ss-pickup" /> : null}
        {err('pickupAvailable') ? (
          <AppText variant="caption" color={colors.danger}>
            {t(err('pickupAvailable'))}
          </AppText>
        ) : null}
      </Card>

      <Button title={t('common.save')} onPress={onSubmit} loading={formState.isSubmitting} style={styles.save} testID="ss-save" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapXs: { marginTop: spacing.xs },
  readonly: { marginBottom: spacing.lg, backgroundColor: colors.surfaceMuted },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, minHeight: 56 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  day: { width: 44 },
  times: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  time: { flex: 1, marginBottom: 0 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, marginBottom: spacing.sm },
  save: { marginTop: spacing.xl, marginBottom: spacing.xxxl },
});

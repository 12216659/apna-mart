// Add / edit a shop product (F7). params: { id? }.
// Catalogue products: only price, MRP, low-stock alert and visibility are editable here (details
// are managed by Apna Mart). Shop-created products: every field. Opening stock only on create;
// later changes go through Inventory so they are recorded in stock history.
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Chip, ErrorState, FormField, Header, InlineAlert, Screen, Skeleton, useToast } from '../../components/common';
import StockBadge from '../../components/product/StockBadge';
import { useCategories } from '../../hooks/useCatalog';
import { useShopMutations, useShopProduct } from '../../hooks/useShop';
import { productSchema } from '../../validation/shopSchemas';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, radius, spacing } from '../../theme';

const EMPTY = { name: '', brand: '', unitLabel: '', categoryId: '', price: '', mrp: '', description: '', stock: '0', lowStockThreshold: '5', isActive: true };

const toForm = (p) => ({
  name: p.name || '',
  brand: p.brand || '',
  unitLabel: p.unitLabel || '',
  categoryId: p.categoryId || '',
  price: String(p.price ?? ''),
  mrp: p.mrp != null ? String(p.mrp) : '',
  description: p.description || '',
  stock: '0',
  lowStockThreshold: String(p.lowStockThreshold ?? 5),
  isActive: p.isActive !== false,
});

/** Only send what this kind of product may change. */
export function productPayload(values, { creating, isCustom }) {
  const base = { price: values.price, mrp: values.mrp, lowStockThreshold: values.lowStockThreshold, isActive: values.isActive };
  if (!creating && !isCustom) return base;
  const details = { ...base, name: values.name, brand: values.brand || null, unitLabel: values.unitLabel, categoryId: values.categoryId, description: values.description };
  return creating ? { ...details, stock: values.stock } : details;
}

export default function ProductFormScreen({ navigation, route }) {
  const id = route.params?.id;
  const creating = !id;
  const { t } = useTranslation();
  const toast = useToast();
  const existing = useShopProduct(id);
  const categories = useCategories();
  const { saveProduct } = useShopMutations();
  const [formError, setFormError] = useState('');
  const p = existing.data;
  const isCustom = creating || Boolean(p?.isCustom);

  const { control, handleSubmit, reset, setError, setValue, formState } = useForm({
    resolver: zodResolver(productSchema(creating)),
    defaultValues: EMPTY,
    mode: 'onTouched',
  });
  const categoryId = useWatch({ control, name: 'categoryId' });

  useEffect(() => {
    if (p) reset(toForm(p));
  }, [p, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    try {
      await saveProduct.mutateAsync({ id, ...productPayload(values, { creating, isCustom }) });
      toast.show(creating ? t('shop.form.created') : t('shop.form.saved'), 'success');
      navigation.goBack();
    } catch (e) {
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });

  if (!creating && existing.isLoading) {
    return (
      <Screen>
        <Header title={t('shop.form.editTitle')} back />
        <Skeleton height={300} borderRadius={radius.lg} />
      </Screen>
    );
  }
  if (!creating && existing.error) {
    return (
      <Screen>
        <Header title={t('shop.form.editTitle')} back />
        <ErrorState error={existing.error} onRetry={existing.refetch} />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Header title={creating ? t('shop.form.addTitle') : t('shop.form.editTitle')} back />
      <InlineAlert message={formError} />

      {!isCustom ? (
        <Card style={styles.catalogue}>
          <AppText variant="h3">{p.name}</AppText>
          <AppText variant="caption" color={colors.textSecondary}>
            {[p.brand, p.unitLabel].filter(Boolean).join(' · ')}
          </AppText>
          <View style={styles.badges}>
            <StockBadge status={p.stockStatus} available={p.availableQuantity} />
          </View>
          <AppText variant="caption" color={colors.textSecondary} style={styles.gapSm}>
            {t('shop.form.catalogueNote')}
          </AppText>
        </Card>
      ) : (
        <>
          <FormField control={control} name="name" label={t('shop.form.name')} placeholder={t('shop.form.namePlaceholder')} testID="pf-name" />
          <FormField control={control} name="brand" label={t('shop.form.brand')} placeholder={t('shop.form.optional')} testID="pf-brand" />
          <FormField control={control} name="unitLabel" label={t('shop.form.unit')} placeholder={t('shop.form.unitPlaceholder')} testID="pf-unit" />
          <AppText variant="label" style={styles.label}>
            {t('shop.form.category')}
          </AppText>
          <View style={styles.chips}>
            {(categories.data || []).map((c) => (
              <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setValue('categoryId', c.id, { shouldValidate: true })} testID={`pf-cat-${c.id}`} />
            ))}
          </View>
          {formState.errors.categoryId ? (
            <AppText variant="caption" color={colors.danger} style={styles.error}>
              {t(formState.errors.categoryId.message, { defaultValue: formState.errors.categoryId.message })}
            </AppText>
          ) : null}
        </>
      )}

      <View style={styles.twoCol}>
        <View style={styles.flex}>
          <FormField control={control} name="price" label={t('shop.form.price')} prefix="₹" keyboardType="decimal-pad" testID="pf-price" />
        </View>
        <View style={styles.flex}>
          <FormField control={control} name="mrp" label={t('shop.form.mrp')} prefix="₹" keyboardType="decimal-pad" placeholder={t('shop.form.optional')} testID="pf-mrp" />
        </View>
      </View>

      {isCustom ? <FormField control={control} name="description" label={t('product.description')} placeholder={t('shop.form.optional')} multiline testID="pf-description" /> : null}

      <View style={styles.twoCol}>
        {creating ? (
          <View style={styles.flex}>
            <FormField control={control} name="stock" label={t('shop.form.openingStock')} keyboardType="number-pad" testID="pf-stock" />
          </View>
        ) : null}
        <View style={styles.flex}>
          <FormField control={control} name="lowStockThreshold" label={t('shop.form.lowStockAt')} keyboardType="number-pad" hint={t('shop.form.lowStockHint')} testID="pf-threshold" />
        </View>
      </View>

      <Controller
        control={control}
        name="isActive"
        render={({ field: { value, onChange } }) => (
          <Card style={styles.switchRow}>
            <View style={styles.flex}>
              <AppText variant="bodyMedium">{t('shop.form.visible')}</AppText>
              <AppText variant="caption" color={colors.textSecondary}>
                {value ? t('shop.form.visibleOn') : t('shop.form.visibleOff')}
              </AppText>
            </View>
            <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.border }} thumbColor={colors.surface} accessibilityLabel={t('shop.form.visible')} />
          </Card>
        )}
      />

      {!creating ? (
        <Button title={t('shop.form.adjustStock')} variant="ghost" icon="cube-outline" fullWidth={false} onPress={() => navigation.navigate('ShopInventory', { adjust: id })} style={styles.adjust} />
      ) : null}
      <Button title={creating ? t('shop.form.create') : t('common.save')} onPress={onSubmit} loading={formState.isSubmitting} style={styles.save} testID="pf-save" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  catalogue: { marginBottom: spacing.lg },
  badges: { flexDirection: 'row', marginTop: spacing.sm },
  gapSm: { marginTop: spacing.sm },
  label: { marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  error: { marginTop: -spacing.md, marginBottom: spacing.lg },
  twoCol: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  adjust: { alignSelf: 'flex-start' },
  save: { marginTop: spacing.md, marginBottom: spacing.xxxl },
});

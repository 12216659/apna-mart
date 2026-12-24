// Add / edit a shop product (F7). params: { id? }.
// Adding and editing share one layout. Catalogue products: everything under "How is it sold?" is the shop's own
// (sizes, price, MRP, description, stock, visibility); the fields above it are shown locked (managed by Apna Mart). Shop-created products: every field incl. subcategory and photo
// (uploaded first, then saved as imageUrl). An edited stock is sent as a change (`stockChange`), so orders placed
// meanwhile still count; it is recorded in stock history like the stock sheet and "Mark out of stock". Delete asks first.
// Every product can be sold in several sizes (components/shop/SizesEditor): details are shared,
// price, MRP, stock and visibility are per size. Sizes are picked from the list of the chosen measurement
// (Weight / Volume / Count, a form-only field); a shop's own description is at most 30 characters.
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useForm, Controller, useFieldArray, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Chip, ConfirmDialog, ErrorState, FormField, Header, ImageWithFallback, InlineAlert, Screen, SegmentedTabs, Skeleton, useToast } from '../../components/common';
import StockBadge from '../../components/product/StockBadge';
import SizesEditor from '../../components/shop/SizesEditor';
import StockAdjustSheet from '../../components/shop/StockAdjustSheet';
import MeasureField from '../../components/shop/MeasureField';
import UnitField from '../../components/shop/UnitField';
import { measureOf } from '../../config/constants';
import { useCategories } from '../../hooks/useCatalog';
import useImageUpload from '../../hooks/useImageUpload';
import { useShopMutations, useShopProduct } from '../../hooks/useShop';
import * as shopService from '../../services/shopService';
import { DESCRIPTION_MAX, productSchema, productSizesSchemaFor } from '../../validation/shopSchemas';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, radius, spacing } from '../../theme';

const EMPTY = { name: '', brand: '', unitLabel: '', categoryId: '', subcategory: '', imageUrl: null, price: '', mrp: '', description: '', stock: '0', lowStockThreshold: '5', isActive: true, several: false, sizes: [], measure: '' };
const EMPTY_SIZE = { id: undefined, unitLabel: '', price: '', mrp: '', stock: '0', lowStockThreshold: '5', isActive: true };

/** One size in the form. An MRP that isn't above the price means the shop gave none. */
const toSize = (s) => ({
  id: s.id,
  unitLabel: s.unitLabel,
  price: String(s.price),
  mrp: s.mrp > s.price ? String(s.mrp) : '',
  stock: String(s.availableQuantity ?? 0),
  lowStockThreshold: String(s.lowStockThreshold ?? 5),
  isActive: s.isActive !== false,
});
const toForm = (p) => ({
  name: p.name || '',
  brand: p.brand || '',
  unitLabel: p.unitLabel || '',
  categoryId: p.categoryId || '',
  subcategory: p.subcategory || '',
  imageUrl: p.isCustom ? p.imageUrl || null : null,
  price: String(p.price ?? ''),
  mrp: p.mrp != null ? String(p.mrp) : '',
  description: p.description || '',
  stock: String(p.availableQuantity ?? 0),
  lowStockThreshold: String(p.lowStockThreshold ?? 5),
  isActive: p.isActive !== false,
  several: Boolean(p.sizes?.length),
  sizes: (p.sizes || []).map(toSize),
  measure: measureOf(p.sizes?.[0]?.unitLabel || p.unitLabel),
});

/** The saved products or sizes of this product. */
const savedOf = (p) => (p?.sizes?.length ? p.sizes : p ? [p] : []);
/** What the typed stock adds to or takes from the saved one; nothing when it is the same. */
const stockChange = (typed, saved) => (saved && typed != null && Number(typed) !== saved.availableQuantity ? { stockChange: Number(typed) - saved.availableQuantity } : {});

/** Only send what this kind of product may change. `saved` = the product as it is now. */
export function productPayload(values, { creating, isCustom, saved = null }) {
  const base = { price: values.price, mrp: values.mrp, lowStockThreshold: values.lowStockThreshold, isActive: values.isActive, unitLabel: values.unitLabel, description: values.description, ...(creating ? {} : stockChange(values.stock, saved)) };
  if (!creating && !isCustom) return base;
  const details = {
    ...base,
    name: values.name,
    brand: values.brand || null,
    categoryId: values.categoryId,
    subcategory: values.subcategory || null,
    imageUrl: values.imageUrl || null,
  };
  return creating ? { ...details, stock: values.stock } : details;
}

/** The sizes and the description, plus the other shared details of a shop's own product. A product Apna Mart has hidden keeps its visibility. */
export function sizesPayload({ sizes, ...v }, { isBlocked = false, isCustom = true, saved = [] } = {}) {
  const details = { name: v.name, brand: v.brand || null, categoryId: v.categoryId, subcategory: v.subcategory || null, imageUrl: v.imageUrl || null };
  return {
    ...(isCustom ? details : {}),
    description: v.description,
    sizes: sizes.map(({ id, stock, isActive, ...s }) => (id ? { id, ...s, ...(isBlocked ? {} : { isActive }), ...stockChange(stock, saved.find((x) => x.id === id)) } : { ...s, isActive, stock: Number(stock) })),
  };
}

export default function ProductFormScreen({ navigation, route }) {
  const id = route.params?.id;
  const creating = !id;
  const { t } = useTranslation();
  const toast = useToast();
  const existing = useShopProduct(id);
  const categories = useCategories();
  const { saveProduct, deleteProduct, adjustStock } = useShopMutations();
  const [formError, setFormError] = useState('');
  const [confirm, setConfirm] = useState(null); // 'delete' | 'outOfStock' | { index, size } = remove that size
  const [adjusting, setAdjusting] = useState(null); // the product or size whose stock is being changed
  const loaded = useRef(false);
  const shownStock = useRef({}); // saved stock per size id, as last shown
  const p = existing.data;
  const isCustom = creating || Boolean(p?.isCustom);
  const locked = !isCustom; // Apna Mart's own details: shown, not editable
  const optional = locked ? '—' : t('shop.form.optional');
  const descriptionMax = Math.max(DESCRIPTION_MAX, (p?.description || '').trim().length); // Apna Mart's, or an older, longer one, may stay

  const { control, handleSubmit, reset, getValues, setError, setValue, clearErrors, formState } = useForm({
    resolver: (values, ...rest) => zodResolver(values.several ? productSizesSchemaFor(descriptionMax) : productSchema(creating, { descriptionMax }))(values, ...rest),
    defaultValues: EMPTY,
    mode: 'onTouched',
  });
  const categoryId = useWatch({ control, name: 'categoryId' });
  const imageUrl = useWatch({ control, name: 'imageUrl' });
  const several = useWatch({ control, name: 'several' });
  const measure = useWatch({ control, name: 'measure' });
  const sizes = useFieldArray({ control, name: 'sizes', keyName: 'key' });

  /** One size ↔ several, keeping what was typed for the first one. */
  const setSeveral = (next) => {
    const v = getValues();
    if (next === v.several) return;
    const keys = ['unitLabel', 'price', 'mrp', 'stock', 'lowStockThreshold', 'isActive'];
    if (next) {
      const first = { ...EMPTY_SIZE, id, ...Object.fromEntries(keys.map((k) => [k, v[k]])) };
      sizes.replace([first, ...(v.sizes.length > 1 ? v.sizes.slice(1) : [EMPTY_SIZE])]);
    } else if (v.sizes[0]) keys.forEach((k) => setValue(k, v.sizes[0][k], { shouldDirty: true }));
    setValue('several', next, { shouldDirty: true });
    clearErrors();
  };

  const dropRow = (index) => {
    sizes.remove(index);
    if (getValues('sizes').length === 1) setSeveral(false); // back to an ordinary one-size product
  };

  const { pickImage, uploading, imageError } = useImageUpload(shopService.uploadProductImage, (url) => setValue('imageUrl', url, { shouldDirty: true }));

  const doDelete = async () => {
    try {
      await deleteProduct.mutateAsync({ id, allSizes: several });
      setConfirm(null);
      toast.show(t('shop.form.deleted', { name: p?.name ?? '' }), 'success');
      navigation.goBack();
    } catch (e) {
      setConfirm(null);
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const removeSize = async () => {
    const { index, size } = confirm;
    try {
      await deleteProduct.mutateAsync({ id: size.id });
      setConfirm(null);
      toast.show(t('shop.form.deleted', { name: `${p.name} (${size.unitLabel})` }), 'success');
      dropRow(index);
      if (size.id === id) navigation.setParams({ id: p.sizes.find((s) => s.id !== id).id }); // this form showed the removed size
    } catch (e) {
      setConfirm(null);
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const markOutOfStock = async () => {
    try {
      await adjustStock.mutateAsync({ id, change: -p.availableQuantity, reason: 'correction', note: t('shop.form.markedOutNote') });
      setConfirm(null);
      toast.show(t('shop.form.markedOut', { name: p.name }), 'success');
    } catch (e) {
      setConfirm(null);
      toast.show(errorMessage(e, t), 'error');
    }
  };

  useEffect(() => {
    // A stock change must not drop unsaved edits; the rows of several sizes are filled in once.
    if (!p) return;
    const before = shownStock.current;
    shownStock.current = Object.fromEntries(savedOf(p).map((s) => [s.id, String(s.availableQuantity)]));
    if (loaded.current && getValues('several')) {
      // Only a stock nobody typed over follows the saved one.
      getValues('sizes').forEach((row, i) => {
        const now = shownStock.current[row.id];
        if (now !== undefined && row.stock === before[row.id] && row.stock !== now) setValue(`sizes.${i}.stock`, now);
      });
      return;
    }
    loaded.current = true;
    reset(toForm(p), { keepDirtyValues: true });
  }, [p, reset, getValues, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    try {
      await saveProduct.mutateAsync({ id, ...(several ? sizesPayload(values, { isBlocked: p?.isBlocked, isCustom, saved: savedOf(p) }) : productPayload(values, { creating, isCustom, saved: p })) });
      toast.show(creating ? t('shop.form.created') : t('shop.form.saved'), 'success');
      navigation.goBack();
    } catch (e) {
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });

  const description = <FormField control={control} name="description" label={t('product.description')} placeholder={t('shop.form.optional')} multiline={locked} maxLength={descriptionMax} hint={t('shop.form.descriptionHint', { max: descriptionMax })} testID="pf-description" />;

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

      <Card style={styles.photoCard}>
        <View style={styles.photo}>
          <ImageWithFallback uri={(locked ? p.imageUrl : imageUrl) || undefined} style={styles.photoImg} fallbackIcon="image-outline" iconColor={colors.textSecondary} />
        </View>
        <View style={styles.flex}>
          {locked ? (
            <>
              <StockBadge status={p.stockStatus} available={p.availableQuantity} />
              <AppText variant="caption" color={colors.textSecondary} style={styles.gapSm}>
                {t('shop.form.catalogueNote')}
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="bodyMedium">{t('shop.form.photo')}</AppText>
              <AppText variant="caption" color={colors.textSecondary}>
                {t('shop.form.photoHint')}
              </AppText>
              <View style={styles.photoActions}>
                <Button title={imageUrl ? t('shop.form.changePhoto') : t('shop.form.choosePhoto')} icon="images-outline" size="sm" variant="outline" fullWidth={false} loading={uploading} onPress={() => pickImage(false)} testID="pf-photo" />
                <Button title={t('shop.form.takePhoto')} icon="camera-outline" size="sm" variant="ghost" fullWidth={false} disabled={uploading} onPress={() => pickImage(true)} testID="pf-camera" />
              </View>
            </>
          )}
        </View>
      </Card>
      <InlineAlert message={imageError} />
      <FormField control={control} name="name" label={t('shop.form.name')} placeholder={t('shop.form.namePlaceholder')} editable={!locked} testID="pf-name" />
      <FormField control={control} name="brand" label={t('shop.form.brand')} placeholder={optional} editable={!locked} testID="pf-brand" />
      <AppText variant="label" style={styles.label}>
        {t('shop.form.category')}
      </AppText>
      <View style={styles.chips}>
        {(categories.data || []).map((c) => (
          <Chip key={c.id} label={c.name} selected={categoryId === c.id} disabled={locked} onPress={() => setValue('categoryId', c.id, { shouldValidate: true })} testID={`pf-cat-${c.id}`} />
        ))}
      </View>
      {formState.errors.categoryId ? (
        <AppText variant="caption" color={colors.danger} style={styles.error}>
          {t(formState.errors.categoryId.message, { defaultValue: formState.errors.categoryId.message })}
        </AppText>
      ) : null}
      <FormField control={control} name="subcategory" label={t('shop.form.subcategory')} placeholder={locked ? '—' : t('shop.form.subcategoryPlaceholder')} editable={!locked} testID="pf-subcategory" />

      {several ? description : null}
      <MeasureField control={control} disabled={locked && Boolean(measureOf(p.unitLabel))} getValues={getValues} setValue={setValue} sizeNames={several ? sizes.fields.map((_, i) => `sizes.${i}.unitLabel`) : ['unitLabel']} />
      <View style={styles.mode}>
        <AppText variant="label">{t('shop.sizes.mode')}</AppText>
        <SegmentedTabs
          value={several ? 'several' : 'one'}
          onChange={(key) => setSeveral(key === 'several')}
          disabled={Boolean(p?.sizes?.length)} // saved sizes are removed one by one, below
          tabs={[
            { key: 'one', label: t('shop.sizes.one') },
            { key: 'several', label: t('shop.sizes.several') },
          ]}
        />
      </View>
      {several ? (
        <SizesEditor
          control={control}
          measure={measure}
          fields={sizes.fields}
          saved={savedOf(p)}
          error={formState.errors.sizes?.message || formState.errors.sizes?.root?.message}
          canRemove={(size) => (size ? Boolean(p.sizes?.length) : !creating || sizes.fields.length > 2)}
          onAdd={() => sizes.append(EMPTY_SIZE)}
          onRemove={(index, size) => (size ? setConfirm({ index, size }) : dropRow(index))}
          onAdjust={(size) => setAdjusting({ ...size, name: p.name, sizes: p.sizes })}
        />
      ) : (
        <>
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <FormField control={control} name="price" label={t('shop.form.price')} prefix="₹" keyboardType="decimal-pad" testID="pf-price" />
            </View>
            <View style={styles.flex}>
              <FormField control={control} name="mrp" label={t('shop.form.mrp')} prefix="₹" keyboardType="decimal-pad" placeholder={t('shop.form.optional')} testID="pf-mrp" />
            </View>
          </View>

          {description}
          <UnitField control={control} name="unitLabel" measure={measure} testID="pf-unit" />

          <View style={styles.twoCol}>
            <View style={styles.flex}>
              {creating ? (
                <FormField control={control} name="stock" label={t('shop.form.openingStock')} keyboardType="number-pad" testID="pf-stock" />
              ) : (
                <FormField control={control} name="stock" label={t('shop.form.currentStock')} keyboardType="number-pad" testID="pf-current-stock" />
              )}
            </View>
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
                <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.border }} thumbColor={colors.surface} activeThumbColor={colors.surface} accessibilityLabel={t('shop.form.visible')} />
              </Card>
            )}
          />

          {!creating ? (
            <View style={styles.stockActions}>
              <Button title={t('shop.form.adjustStock')} variant="ghost" icon="cube-outline" fullWidth={false} onPress={() => setAdjusting(p)} testID="pf-adjust-stock" />
              {p?.availableQuantity > 0 ? <Button title={t('shop.form.markOutOfStock')} variant="ghost" icon="remove-circle-outline" fullWidth={false} onPress={() => setConfirm('outOfStock')} testID="pf-out-of-stock" /> : null}
            </View>
          ) : null}
        </>
      )}
      <Button title={creating ? t('shop.form.create') : t('common.save')} onPress={onSubmit} loading={formState.isSubmitting} disabled={uploading} style={styles.save} testID="pf-save" />
      {!creating ? <Button title={t('shop.form.delete')} variant="ghost" icon="trash-outline" onPress={() => setConfirm('delete')} style={styles.delete} testID="pf-delete" /> : null}

      <ConfirmDialog
        visible={confirm === 'delete'}
        title={t('shop.form.deleteTitle', { name: p?.name ?? '' })}
        message={t('shop.form.deleteBody')}
        confirmLabel={t('shop.form.delete')}
        destructive
        loading={deleteProduct.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={doDelete}
      />
      <ConfirmDialog
        visible={confirm === 'outOfStock'}
        title={t('shop.form.markOutTitle')}
        message={t('shop.form.markOutBody', { count: p?.availableQuantity ?? 0 })}
        confirmLabel={t('shop.form.markOutOfStock')}
        loading={adjustStock.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={markOutOfStock}
      />
      <ConfirmDialog
        visible={Boolean(confirm?.size)}
        title={t('shop.sizes.removeTitle', { size: confirm?.size?.unitLabel ?? '' })}
        message={t('shop.sizes.removeBody')}
        confirmLabel={t('shop.sizes.remove')}
        destructive
        loading={deleteProduct.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={removeSize}
      />
      {adjusting ? <StockAdjustSheet product={adjusting} onClose={() => setAdjusting(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gapSm: { marginTop: spacing.sm },
  label: { marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  error: { marginTop: -spacing.md, marginBottom: spacing.lg },
  twoCol: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  stockActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  save: { marginTop: spacing.md },
  delete: { marginTop: spacing.sm, marginBottom: spacing.xxxl },
  mode: { marginBottom: spacing.md },
  photoCard: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', marginBottom: spacing.lg },
  photo: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoImg: { width: '100%', height: '100%' },
  photoActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
});

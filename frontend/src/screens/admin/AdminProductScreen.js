// One product across every store: details, prices and stock per store, edit, hide / restore, remove.
// params: { id }. Prices and stock belong to each shop; the admin corrects the shared product details.
// A product sold in several sizes is one page: details are shared, pack size and MRP are edited per size,
// and hiding or removing covers every size (the backend does that).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, BottomSheet, Button, Chip, EmptyState, ErrorState, ImageWithFallback, InlineAlert, Input, useToast } from '../../components/common';
import { AdminPage, AdminRow, AdminSection, PickerSheet, ReasonSheet } from '../../components/admin/AdminKit';
import { useAdminCategories, useAdminItem, useAdminMutations } from '../../hooks/useAdmin';
import useImageUpload from '../../hooks/useImageUpload';
import { useLanguage } from '../../context/LanguageContext';
import * as adminService from '../../services/adminService';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDate } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';
import { BackButton, Facts, Loading } from './AdminDetailScreens';

const TEXT_FIELDS = ['name', 'brand', 'unitLabel', 'subcategory', 'description'];
const SIZE_FIELDS = ['unitLabel']; // plus MRP: what belongs to one size

/** `part`: 'all' (sold in one size) | 'shared' (details of every size) | 'size' (pack size and MRP of one). */
function EditSheet({ product, part = 'all', onClose }) {
  const { t } = useTranslation();
  const toast = useToast();
  const categories = useAdminCategories();
  const { updateProduct } = useAdminMutations();
  const [f, setF] = useState(() => ({
    ...Object.fromEntries(TEXT_FIELDS.map((k) => [k, product[k] ?? ''])),
    mrp: product.mrp != null ? String(product.mrp) : '',
    categoryId: product.categoryId,
    categoryName: product.categoryName,
    imageUrl: product.imageUrl,
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [picking, setPicking] = useState(false);
  const set = (patch) => setF((old) => ({ ...old, ...patch }));
  const fields = TEXT_FIELDS.filter((k) => part === 'all' || SIZE_FIELDS.includes(k) === (part === 'size'));
  const withMrp = part !== 'shared';
  const withDetails = part !== 'size';
  const { pickImage, uploading, imageError } = useImageUpload(adminService.uploadImage, (imageUrl) => set({ imageUrl }));

  const save = async () => {
    const mrp = Number(f.mrp);
    const e = {};
    if (f.name.trim().length < 2) e.name = t('admin.prod.v.name');
    if (!f.unitLabel.trim()) e.unitLabel = t('admin.prod.v.unit');
    if (withMrp && !(mrp > 0)) e.mrp = t('admin.prod.v.mrp');
    setErrors(e);
    setFormError('');
    if (Object.keys(e).length) return;
    // Only what changed, so an untouched field never overwrites someone else's edit.
    const next = { ...Object.fromEntries(fields.map((k) => [k, f[k].trim()])), ...(withMrp ? { mrp } : {}), ...(withDetails ? { categoryId: f.categoryId, imageUrl: f.imageUrl } : {}) };
    const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => (v || null) !== (product[k] || null)));
    if (!Object.keys(patch).length) return onClose();
    try {
      await updateProduct.mutateAsync({ id: product.productId, ...patch });
      toast.show(t('admin.prod.saved'), 'success');
      onClose();
    } catch (err) {
      setErrors(err?.fieldErrors || {});
      setFormError(errorMessage(err, t));
    }
  };

  const labels = { name: t('shop.form.name'), brand: t('shop.form.brand'), unitLabel: t('admin.prod.unit'), subcategory: t('shop.form.subcategory'), description: t('admin.prod.description') };
  return (
    <BottomSheet visible onClose={onClose} title={part === 'size' ? t('admin.prod.editSize', { size: product.unitLabel }) : t('admin.prod.editTitle')} maxHeight="92%" footer={<Button title={t('common.save')} loading={updateProduct.isPending} disabled={uploading} onPress={save} testID="prod-save" />}>
      <InlineAlert message={formError} />
      {part === 'shared' ? (
        <AppText variant="caption" color={colors.textSecondary}>
          {t('admin.prod.sharedHint')}
        </AppText>
      ) : null}
      {withDetails ? (
        <View style={styles.photoRow}>
          <ImageWithFallback uri={f.imageUrl} style={styles.photo} />
          <View style={styles.flex}>
            <AppText variant="caption" color={imageError ? colors.danger : colors.textSecondary}>
              {imageError || t('shop.form.photoHint')}
            </AppText>
            <Button title={t(f.imageUrl ? 'shop.form.changePhoto' : 'shop.form.choosePhoto')} variant="outline" size="sm" fullWidth={false} icon="image-outline" loading={uploading} onPress={() => pickImage()} style={styles.gapSm} />
          </View>
        </View>
      ) : null}
      {fields.map((k) => (
        <Input key={k} label={labels[k]} value={f[k]} onChangeText={(v) => set({ [k]: v })} error={errors[k]} multiline={k === 'description'} maxLength={k === 'description' ? 500 : 80} testID={`prod-${k}`} />
      ))}
      {withMrp ? <Input label={t('shop.form.mrp')} prefix="₹" value={f.mrp} onChangeText={(mrp) => set({ mrp: mrp.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" maxLength={9} error={errors.mrp} testID="prod-mrp" /> : null}
      {withDetails ? (
        <>
          <AppText variant="label" style={styles.gapSm}>
            {t('shop.form.category')}
          </AppText>
          <Button title={f.categoryName} variant="outline" size="sm" fullWidth={false} iconRight="chevron-down" onPress={() => setPicking(true)} style={styles.gapSm} testID="prod-category" />
          {errors.categoryId ? (
            <AppText variant="caption" color={colors.danger}>
              {errors.categoryId}
            </AppText>
          ) : null}
          <PickerSheet
            visible={picking}
            title={t('shop.form.category')}
            options={categories.data || []}
            value={f.categoryId}
            onSelect={(c) => {
              set({ categoryId: c.id, categoryName: c.name });
              setPicking(false);
            }}
            onClose={() => setPicking(false)}
          />
        </>
      ) : null}
    </BottomSheet>
  );
}

export default function AdminProductScreen({ navigation, route }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const id = route.params?.id;
  const q = useAdminItem('product', id);
  const { setProductBlocked, removeProduct } = useAdminMutations();
  const [sheet, setSheet] = useState(null); // 'edit' | 'hide' | 'remove' | { size } = edit that size
  const p = q.data;
  const back = <BackButton navigation={navigation} />;
  if (q.isLoading) return <Loading title={t('admin.products')} back={back} />;
  if (!p)
    return (
      <AdminPage detail title={t('admin.products')} actions={back}>
        {q.error?.status === 404 ? <EmptyState icon="pricetags-outline" title={t('admin.prod.notFound')} body="" /> : <ErrorState error={q.error} onRetry={q.refetch} />}
      </AdminPage>
    );

  const sizes = p.sizes || [];
  const coversAll = sizes.length ? ` ${t('admin.prod.coversSizes', { count: sizes.length })}` : '';

  const setBlocked = async (blocked, reason) => {
    try {
      await setProductBlocked.mutateAsync({ productId: p.productId, blocked, reason });
      setSheet(null);
      toast.show(t(blocked ? 'admin.prod.blockedToast' : 'admin.prod.restoredToast', { name: p.name }), blocked ? 'info' : 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };
  const remove = async (reason) => {
    try {
      await removeProduct.mutateAsync({ id: p.productId, reason });
      setSheet(null);
      toast.show(t('admin.prod.removedToast', { name: p.name }), 'info');
      navigation.navigate('AdminProducts');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <AdminPage detail
      title={p.name}
      subtitle={[p.brand, sizes.length ? t('product.sizesCount', { count: sizes.length }) : p.unitLabel, p.categoryName].filter(Boolean).join(' · ')}
      refreshing={q.isRefetching}
      onRefresh={q.refetch}
      actions={
        <>
          {back}
          <Button title={t('admin.prod.edit')} variant="outline" icon="create-outline" size="sm" fullWidth={false} onPress={() => setSheet('edit')} testID="prod-edit" />
          {p.blocked ? (
            <Button title={t('admin.prod.restore')} size="sm" fullWidth={false} loading={setProductBlocked.isPending} onPress={() => setBlocked(false)} testID="prod-restore" />
          ) : (
            <Button title={t('admin.prod.hide')} variant="outline" size="sm" fullWidth={false} onPress={() => setSheet('hide')} testID="prod-hide" />
          )}
          <Button title={t('admin.prod.remove')} variant="danger" size="sm" fullWidth={false} onPress={() => setSheet('remove')} testID="prod-remove" />
        </>
      }
    >
      {p.blocked ? <InlineAlert tone="danger" message={t('admin.prod.blockedNote', { reason: p.blockReason || '—' })} /> : null}
      {p.possibleDuplicate ? <InlineAlert tone="warning" message={t('admin.prod.duplicateNote')} /> : null}
      <View style={styles.columns}>
        <View style={styles.imageBox}>
          <ImageWithFallback uri={p.imageUrl} style={styles.image} iconSize={48} accessibilityLabel={p.name} />
        </View>
        <View style={styles.facts}>
          <Facts
            rows={[
              [t('admin.prod.source'), p.isCustom ? t('admin.prod.addedBy', { store: p.storeName }) : t('admin.prod.master')],
              [t('shop.form.category'), p.categoryName],
              p.subcategory ? [t('admin.prod.subcategory'), p.subcategory] : null,
              sizes.length ? null : [t('shop.form.mrp'), p.mrp != null ? formatCurrency(p.mrp) : '—'],
              [t('admin.prod.stockTotal'), String(p.stock)],
              p.createdAt ? [t('admin.prod.added'), formatDate(p.createdAt, lang)] : null,
              p.description ? [t('admin.prod.description'), p.description] : null,
            ]}
          />
        </View>
      </View>
      {sizes.length ? (
        <AdminSection title={t('admin.prod.sizesTitle')} count={sizes.length}>
          <View style={styles.list}>
            {sizes.map((s, i) => (
              <View key={s.productId} style={i > 0 && styles.divider}>
                <AdminRow
                  title={s.unitLabel}
                  subtitle={[s.storeName && t('admin.prod.addedBy', { store: s.storeName }), t('admin.prod.stockLine', { count: s.stock }), `${t('shop.form.mrp')} ${formatCurrency(s.mrp)}`].filter(Boolean).join(' · ')}
                  pill={!s.isActive ? <Chip label={t('admin.prod.offByShop')} tone="neutral" /> : s.stock <= 0 ? <Chip label={t('admin.prod.outOfStock')} tone="accent" /> : null}
                  meta={formatCurrency(s.price)}
                  right={<Button title={t('admin.prod.edit')} size="sm" variant="ghost" fullWidth={false} onPress={() => setSheet({ size: s })} accessibilityLabel={t('admin.prod.editSize', { size: s.unitLabel })} testID={`size-edit-${s.productId}`} />}
                />
              </View>
            ))}
          </View>
        </AdminSection>
      ) : null}
      <AdminSection title={t('admin.prod.storesTitle')} count={p.stores.length}>
        {p.stores.length ? (
          <View style={styles.list}>
            {p.stores.map((s, i) => (
              <View key={s.storeId} style={i > 0 && styles.divider}>
                <AdminRow
                  title={s.storeName}
                  subtitle={t('admin.prod.stockLine', { count: s.stock })}
                  pill={!s.storeIsLive ? <Chip label={t('admin.store.hiddenStore')} tone="danger" /> : !s.isActive ? <Chip label={t('admin.prod.offByShop')} tone="neutral" /> : s.stock <= 0 ? <Chip label={t('admin.prod.outOfStock')} tone="accent" /> : null}
                  meta={s.sizesCount ? t('product.from', { price: formatCurrency(s.price) }) : formatCurrency(s.price)}
                  onPress={() => navigation.navigate('AdminStoreDetail', { id: s.storeId })}
                />
              </View>
            ))}
          </View>
        ) : (
          <AppText variant="bodySm" color={colors.textSecondary}>
            {t('admin.prod.noStores')}
          </AppText>
        )}
      </AdminSection>
      {sheet?.size ? <EditSheet product={{ ...p, ...sheet.size }} part="size" onClose={() => setSheet(null)} /> : null}
      {sheet === 'edit' ? <EditSheet product={p} part={sizes.length ? 'shared' : 'all'} onClose={() => setSheet(null)} /> : null}
      <ReasonSheet
        visible={sheet === 'hide'}
        title={t('admin.prod.hideTitle', { name: p.name })}
        body={t('admin.prod.hideBody') + coversAll}
        confirmLabel={t('admin.prod.hide')}
        presets={['unsafe', 'misleading', 'notAllowed']}
        busy={setProductBlocked.isPending}
        onConfirm={(reason) => setBlocked(true, reason)}
        onClose={() => setSheet(null)}
        testID="prod-hide-reason"
      />
      <ReasonSheet
        visible={sheet === 'remove'}
        title={t('admin.prod.removeTitle', { name: p.name })}
        body={t('admin.prod.removeBody') + coversAll}
        confirmLabel={t('admin.prod.remove')}
        presets={['duplicateProduct', 'unsafe', 'notAllowed']}
        busy={removeProduct.isPending}
        onConfirm={remove}
        onClose={() => setSheet(null)}
        testID="prod-remove-reason"
      />
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapSm: { marginTop: spacing.sm },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.lg },
  photo: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.imageWell },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, marginTop: spacing.sm },
  imageBox: { width: 220, height: 220, borderRadius: radius.md, backgroundColor: colors.imageWell, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  facts: { flexGrow: 1, flexShrink: 1, flexBasis: 280 },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
});

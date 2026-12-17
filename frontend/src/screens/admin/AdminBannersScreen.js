// Home page banners: add, edit (photo, text, promo label, link, dates), show / hide, reorder, delete.
// Customers see live banners in this order the next time their home page loads.
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, BannerCarousel, BottomSheet, Button, Chip, ConfirmDialog, EmptyState, ErrorState, IconButton, ImageWithFallback, InlineAlert, Input, Skeleton, useToast } from '../../components/common';
import { AdminPage, MoveButtons, PickerSheet, Thumb } from '../../components/admin/AdminKit';
import { flattenPages } from '../../hooks/useCatalog';
import { useAdminBanners, useAdminCategories, useAdminList, useAdminMutations } from '../../hooks/useAdmin';
import useDebounce from '../../hooks/useDebounce';
import useImageUpload from '../../hooks/useImageUpload';
import { useLanguage } from '../../context/LanguageContext';
import * as adminService from '../../services/adminService';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { formatDate } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

const STATE_TONE = { live: 'primary', scheduled: 'info', ended: 'neutral', inactive: 'neutral' };
const pad = (n) => String(n).padStart(2, '0');
const toDay = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** '2026-10-20' → start (or last second) of that day as ISO; '' → null; anything else → undefined. */
export function dayToIso(text, endOfDay = false) {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}`);
  return Number.isNaN(d.getTime()) || toDay(d) !== value ? undefined : d.toISOString();
}

function BannerForm({ banner, onClose }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { saveBanner } = useAdminMutations();
  const categories = useAdminCategories();
  const [f, setF] = useState(() => ({
    title: banner?.title ?? '',
    description: banner?.description ?? '',
    promoLabel: banner?.promoLabel ?? '',
    imageUrl: banner?.imageUrl ?? null,
    tone: banner?.tone ?? 'green',
    target: banner?.target ?? { type: 'none', id: null, name: null },
    from: toDay(banner?.startsAt),
    until: toDay(banner?.endsAt),
    isActive: banner?.isActive ?? true,
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [picking, setPicking] = useState(false);
  const [storeText, setStoreText] = useState('');
  const storeQuery = useDebounce(storeText.trim(), SEARCH_DEBOUNCE_MS);
  const stores = useAdminList('stores', { q: storeQuery || undefined }, { enabled: picking && f.target.type === 'store' });
  const set = (patch) => setF((old) => ({ ...old, ...patch }));
  const { pickImage, uploading, imageError } = useImageUpload((file) => adminService.uploadImage({ ...file, folder: 'banners' }), (imageUrl) => set({ imageUrl }));

  const save = async () => {
    const startsAt = dayToIso(f.from);
    const endsAt = dayToIso(f.until, true);
    const e = {};
    if (f.title.trim().length < 2) e.title = t('admin.banner.v.title');
    if (startsAt === undefined) e.startsAt = t('admin.banner.v.date');
    if (endsAt === undefined) e.endsAt = t('admin.banner.v.date');
    if (f.target.type !== 'none' && !f.target.id) e.target = t('admin.banner.v.target');
    setErrors(e);
    setFormError('');
    if (Object.keys(e).length) return;
    try {
      await saveBanner.mutateAsync({
        id: banner?.id,
        title: f.title.trim(),
        description: f.description.trim(),
        promoLabel: f.promoLabel.trim(),
        imageUrl: f.imageUrl,
        tone: f.tone,
        target: { type: f.target.type, id: f.target.id },
        startsAt,
        endsAt,
        isActive: f.isActive,
      });
      toast.show(t(banner ? 'admin.banner.saved' : 'admin.banner.added'), 'success');
      onClose();
    } catch (err) {
      setErrors(err?.fieldErrors || {});
      setFormError(errorMessage(err, t));
    }
  };

  const options = f.target.type === 'store' ? flattenPages(stores.data) : categories.data || [];
  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={t(banner ? 'admin.banner.editTitle' : 'admin.banner.addTitle')}
      maxHeight="92%"
      footer={<Button title={t('admin.banner.save')} loading={saveBanner.isPending} disabled={uploading} onPress={save} testID="banner-save" />}
    >
      <InlineAlert message={formError} />
      <AppText variant="label" style={styles.label}>
        {t('admin.banner.preview')}
      </AppText>
      <View style={styles.preview} pointerEvents="none">
        <BannerCarousel
          banners={[{ id: 'preview', title: f.title || t('admin.banner.title'), subtitle: f.description, promoLabel: f.promoLabel, imageUrl: f.imageUrl, tone: f.tone, target: f.target.type === 'none' ? null : f.target }]}
        />
      </View>

      <View style={styles.photoRow}>
        <ImageWithFallback uri={f.imageUrl} style={styles.photo} fallbackIcon="image-outline" />
        <View style={styles.flex}>
          <AppText variant="caption" color={imageError || errors.image ? colors.danger : colors.textSecondary}>
            {imageError || errors.image || t('shop.form.photoHint')}
          </AppText>
          <View style={styles.wrap}>
            <Button title={t(f.imageUrl ? 'shop.form.changePhoto' : 'shop.form.choosePhoto')} variant="outline" size="sm" fullWidth={false} icon="image-outline" loading={uploading} onPress={() => pickImage()} testID="banner-photo" />
            {f.imageUrl ? <Button title={t('admin.banner.removePhoto')} variant="ghost" size="sm" fullWidth={false} onPress={() => set({ imageUrl: null })} /> : null}
          </View>
        </View>
      </View>

      <Input label={t('admin.banner.title')} value={f.title} onChangeText={(title) => set({ title })} maxLength={60} error={errors.title} testID="banner-title" />
      <Input label={t('admin.banner.description')} value={f.description} onChangeText={(description) => set({ description })} maxLength={120} error={errors.description} testID="banner-description" />
      <Input label={t('admin.banner.promo')} value={f.promoLabel} onChangeText={(promoLabel) => set({ promoLabel })} maxLength={24} placeholder={t('admin.banner.promoPlaceholder')} error={errors.promoLabel} testID="banner-promo" />

      <AppText variant="label" style={styles.label}>
        {t('admin.banner.colour')}
      </AppText>
      <View style={styles.wrap}>
        {['green', 'orange'].map((tone) => (
          <Chip key={tone} label={t(`admin.banner.tones.${tone}`)} selected={f.tone === tone} onPress={() => set({ tone })} testID={`banner-tone-${tone}`} />
        ))}
      </View>

      <AppText variant="label" style={styles.label}>
        {t('admin.banner.opens')}
      </AppText>
      <View style={styles.wrap}>
        {['none', 'category', 'store'].map((type) => (
          <Chip
            key={type}
            label={t(`admin.banner.targets.${type}`)}
            selected={f.target.type === type}
            onPress={() => {
              if (f.target.type !== type) set({ target: { type, id: null, name: null } });
              setPicking(type !== 'none');
            }}
            testID={`banner-target-${type}`}
          />
        ))}
      </View>
      {f.target.type !== 'none' ? (
        <Button title={f.target.name || t('admin.banner.choose')} variant="outline" size="sm" fullWidth={false} iconRight="chevron-down" onPress={() => setPicking(true)} style={styles.gapSm} testID="banner-target-pick" />
      ) : null}
      {errors.target ? (
        <AppText variant="caption" color={colors.danger} style={styles.gapSm}>
          {errors.target}
        </AppText>
      ) : null}
      {f.target.type === 'store' ? (
        <AppText variant="caption" color={colors.textSecondary} style={styles.gapSm}>
          {t('admin.banner.storeHint')}
        </AppText>
      ) : null}

      <View style={[styles.twoCol, styles.gapLg]}>
        <Input label={t('admin.banner.from')} value={f.from} onChangeText={(from) => set({ from })} placeholder="YYYY-MM-DD" maxLength={10} error={errors.startsAt} style={styles.flex} testID="banner-from" />
        <Input label={t('admin.banner.until')} value={f.until} onChangeText={(until) => set({ until })} placeholder="YYYY-MM-DD" maxLength={10} error={errors.endsAt} style={styles.flex} testID="banner-until" />
      </View>
      <View style={styles.switchRow}>
        <AppText variant="bodyMedium" style={styles.flex}>
          {t('admin.banner.active')}
        </AppText>
        <Switch value={f.isActive} onValueChange={(isActive) => set({ isActive })} trackColor={{ true: colors.primary, false: colors.borderStrong }} thumbColor={colors.surface} activeThumbColor={colors.surface} accessibilityLabel={t('admin.banner.active')} testID="banner-active" />
      </View>

      <PickerSheet
        visible={picking}
        title={t(`admin.banner.targets.${f.target.type}`)}
        options={options}
        value={f.target.id}
        loading={f.target.type === 'store' ? stores.isLoading : categories.isLoading}
        search={f.target.type === 'store' ? { value: storeText, onChange: setStoreText } : undefined}
        onSelect={(o) => {
          set({ target: { type: f.target.type, id: o.id, name: o.name } });
          setErrors((e) => ({ ...e, target: undefined }));
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
        testID="banner-pick"
      />
    </BottomSheet>
  );
}

function BannerRow({ b, first, last, busy, onMove, onToggle, onEdit, onDelete }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const dates = b.startsAt || b.endsAt ? t('admin.banner.dates', { from: b.startsAt ? formatDate(b.startsAt, lang) : '…', until: b.endsAt ? formatDate(b.endsAt, lang) : '…' }) : null;
  const opens = b.target.type === 'none' ? t('admin.banner.targets.none') : t('admin.banner.opensName', { name: b.target.name || '—' });
  return (
    <View style={styles.row} testID={`banner-${b.id}`}>
      <MoveButtons name={b.title} first={first} last={last} busy={busy} onMove={onMove} testID={`banner-${b.id}`} />
      <Thumb uri={b.imageUrl} wide />
      <View style={styles.rowText}>
        <View style={styles.titleLine}>
          <AppText variant="bodyMedium" style={styles.shrink}>
            {b.title}
          </AppText>
          <Chip label={t(`admin.banner.states.${b.state}`)} tone={STATE_TONE[b.state]} />
          {b.promoLabel ? <Chip label={b.promoLabel} tone="accent" /> : null}
        </View>
        <AppText variant="caption" color={colors.textSecondary}>
          {[b.description, opens, dates].filter(Boolean).join(' · ')}
        </AppText>
      </View>
      <View style={styles.rowActions}>
        <Switch
          value={b.isActive}
          onValueChange={onToggle}
          disabled={busy}
          trackColor={{ true: colors.primary, false: colors.borderStrong }}
          thumbColor={colors.surface} activeThumbColor={colors.surface}
          accessibilityLabel={t('admin.banner.showName', { name: b.title })}
          testID={`banner-toggle-${b.id}`}
        />
        <IconButton icon="create-outline" variant="plain" onPress={onEdit} accessibilityLabel={t('admin.banner.editName', { name: b.title })} testID={`banner-edit-${b.id}`} />
        <IconButton icon="trash-outline" variant="plain" onPress={onDelete} accessibilityLabel={t('admin.banner.deleteName', { name: b.title })} testID={`banner-delete-${b.id}`} />
      </View>
    </View>
  );
}

export default function AdminBannersScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const q = useAdminBanners();
  const { saveBanner, deleteBanner, moveBanner } = useAdminMutations();
  const [form, setForm] = useState(null); // { banner? }
  const [deleting, setDeleting] = useState(null);
  const list = q.data || [];
  const run = async (action, message) => {
    try {
      await action();
      if (message) toast.show(message, 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };
  const addButton = <Button title={t('admin.banner.add')} icon="add" size="sm" fullWidth={false} onPress={() => setForm({})} testID="banner-add" />;

  return (
    <AdminPage title={t('admin.banners')} subtitle={t('admin.banner.hint')} actions={addButton} refreshing={q.isRefetching} onRefresh={q.refetch}>
      {q.error && !q.data ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : !q.data ? (
        <Skeleton height={200} borderRadius={radius.md} />
      ) : !list.length ? (
        <EmptyState icon="images-outline" title={t('admin.banner.none')} body={t('admin.banner.noneBody')} />
      ) : (
        <View style={styles.list}>
          {list.map((b, i) => (
            <View key={b.id} style={i > 0 && styles.divider}>
              <BannerRow
                b={b}
                first={i === 0}
                last={i === list.length - 1}
                busy={moveBanner.isPending || saveBanner.isPending}
                onMove={(direction) => run(() => moveBanner.mutateAsync({ id: b.id, direction }))}
                onToggle={(isActive) => run(() => saveBanner.mutateAsync({ id: b.id, isActive }), t(isActive ? 'admin.banner.shown' : 'admin.banner.hidden', { name: b.title }))}
                onEdit={() => setForm({ banner: b })}
                onDelete={() => setDeleting(b)}
              />
            </View>
          ))}
        </View>
      )}
      {form ? <BannerForm banner={form.banner} onClose={() => setForm(null)} /> : null}
      <ConfirmDialog
        visible={Boolean(deleting)}
        title={t('admin.banner.deleteTitle', { name: deleting?.title ?? '' })}
        message={t('admin.banner.deleteBody')}
        confirmLabel={t('admin.banner.delete')}
        destructive
        loading={deleteBanner.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => run(() => deleteBanner.mutateAsync(deleting.id), t('admin.banner.deleted')).then(() => setDeleting(null))}
      />
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  label: { marginTop: spacing.md, marginBottom: spacing.sm },
  gapSm: { marginTop: spacing.sm },
  gapLg: { marginTop: spacing.lg },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  preview: { overflow: 'hidden' },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.lg },
  photo: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.imageWell },
  twoCol: { flexDirection: 'row', gap: spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 160, gap: 2 },
  titleLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: 'auto' },
});

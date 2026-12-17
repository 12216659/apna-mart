// Admin catalogue: categories (rename, show/hide, "New" tag, order, add) and every product in every store
// (search, filter by category, store and state, open one to edit, hide or remove it).
// route.params: { tab, storeId, storeName } – opened from a dashboard card or a store.
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Chip, ErrorState, Input, SearchBar, Skeleton, useToast } from '../../components/common';
import { AdminList, AdminPage, AdminRow, AdminTabs, MoveButtons, PickerSheet, ReasonSheet, Thumb } from '../../components/admin/AdminKit';
import { flattenPages } from '../../hooks/useCatalog';
import useDebounce from '../../hooks/useDebounce';
import { useAdminCategories, useAdminList, useAdminMutations } from '../../hooks/useAdmin';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

function CategoryRow({ c, first, last, onMove, onToggle, onToggleNew, onRename, busy }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  return (
    <View style={styles.catRow} testID={`cat-${c.id}`}>
      <MoveButtons name={c.name} first={first} last={last} busy={busy} onMove={onMove} testID={`cat-${c.id}`} />
      <View style={styles.catText}>
        {editing ? (
          <View style={styles.editRow}>
            <View style={styles.flex}>
              <Input value={name} onChangeText={setName} maxLength={40} accessibilityLabel={t('admin.cat.name')} testID={`cat-name-${c.id}`} />
            </View>
            <Button
              title={t('common.save')}
              size="sm"
              fullWidth={false}
              disabled={name.trim().length < 2}
              onPress={async () => {
                if (await onRename(name.trim())) setEditing(false);
              }}
            />
          </View>
        ) : (
          <>
            <View style={styles.titleLine}>
              <AppText variant="bodyMedium" color={c.isActive ? colors.textPrimary : colors.textMuted}>
                {c.name}
              </AppText>
              {!c.isActive ? <Chip label={t('admin.cat.hidden')} tone="neutral" /> : null}
            </View>
            <AppText variant="caption" color={colors.textSecondary}>
              {t('admin.cat.products', { count: c.productCount })}
            </AppText>
          </>
        )}
      </View>
      {!editing ? <Button title={t('admin.cat.rename')} variant="ghost" size="sm" fullWidth={false} onPress={() => setEditing(true)} /> : null}
      <Chip label={t('product.new')} selected={c.isNew} onPress={onToggleNew} testID={`cat-new-${c.id}`} />
      <Switch
        value={c.isActive}
        onValueChange={onToggle}
        disabled={busy}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={colors.surface} activeThumbColor={colors.surface}
        accessibilityLabel={t('admin.cat.visible', { name: c.name })}
        testID={`cat-visible-${c.id}`}
      />
    </View>
  );
}

function Categories() {
  const { t } = useTranslation();
  const toast = useToast();
  const cats = useAdminCategories();
  const { createCategory, updateCategory, moveCategory } = useAdminMutations();
  const [newName, setNewName] = useState('');
  const [newError, setNewError] = useState('');
  const busy = updateCategory.isPending || moveCategory.isPending;

  const add = async () => {
    setNewError('');
    try {
      await createCategory.mutateAsync(newName.trim());
      setNewName('');
      toast.show(t('admin.cat.added'), 'success');
    } catch (e) {
      setNewError(e?.fieldErrors?.name || errorMessage(e, t));
    }
  };

  if (cats.error && !cats.data) return <ErrorState error={cats.error} onRetry={cats.refetch} />;
  if (!cats.data) return <Skeleton height={240} borderRadius={radius.md} />;
  const list = cats.data;
  return (
    <>
      <AppText variant="bodySm" color={colors.textSecondary} style={styles.hint}>
        {t('admin.cat.hint')}
      </AppText>
      <View style={styles.list}>
        {list.map((c, i) => (
          <View key={c.id} style={i > 0 && styles.divider}>
            <CategoryRow
              c={c}
              first={i === 0}
              last={i === list.length - 1}
              busy={busy}
              onMove={(direction) => moveCategory.mutate({ id: c.id, direction })}
              onToggle={(v) => updateCategory.mutate({ id: c.id, isActive: v }, { onSuccess: () => toast.show(v ? t('admin.cat.shown', { name: c.name }) : t('admin.cat.hiddenToast', { name: c.name }), 'info') })}
              onToggleNew={() => updateCategory.mutate({ id: c.id, isNew: !c.isNew })}
              onRename={async (name) => {
                try {
                  await updateCategory.mutateAsync({ id: c.id, name });
                  return true;
                } catch (e) {
                  toast.show(e?.fieldErrors?.name || errorMessage(e, t), 'error');
                  return false;
                }
              }}
            />
          </View>
        ))}
      </View>
      <View style={styles.addRow}>
        <View style={styles.flex}>
          <Input value={newName} onChangeText={setNewName} placeholder={t('admin.cat.newPlaceholder')} maxLength={40} error={newError || undefined} testID="cat-new-name" />
        </View>
        <Button title={t('admin.cat.add')} icon="add" fullWidth={false} disabled={newName.trim().length < 2} loading={createCategory.isPending} onPress={add} testID="cat-add" />
      </View>
    </>
  );
}

const FILTERS = ['all', 'active', 'blocked', 'shop', 'duplicate'];
const priceLabel = (p) => (p.minPrice == null ? null : p.minPrice === p.maxPrice ? formatCurrency(p.minPrice) : `${formatCurrency(p.minPrice)} – ${formatCurrency(p.maxPrice)}`);

function Products({ navigation, initialStore }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  const [category, setCategory] = useState(null);
  const [store, setStore] = useState(initialStore);
  const [picking, setPicking] = useState(null); // 'category' | 'store'
  const [storeText, setStoreText] = useState('');
  const storeQ = useDebounce(storeText.trim(), SEARCH_DEBOUNCE_MS);
  const categories = useAdminCategories();
  const stores = useAdminList('stores', { q: storeQ || undefined }, { enabled: picking === 'store' });
  useEffect(() => {
    if (initialStore) Promise.resolve().then(() => setStore(initialStore)); // opened again for another store
  }, [initialStore]);
  const filters = { q: q || undefined, categoryId: category?.id, storeId: store?.id, source: filter === 'shop' ? 'shop' : undefined, status: ['active', 'blocked', 'duplicate'].includes(filter) ? filter : undefined };
  const list = useAdminList('products', filters);
  const { setProductBlocked } = useAdminMutations();
  const [blocking, setBlocking] = useState(null);
  const items = flattenPages(list.data).map((p) => ({ ...p, id: p.productId }));

  const set = async (p, blocked, reason) => {
    try {
      await setProductBlocked.mutateAsync({ productId: p.productId, blocked, reason });
      setBlocking(null);
      toast.show(blocked ? t('admin.prod.blockedToast', { name: p.name }) : t('admin.prod.restoredToast', { name: p.name }), blocked ? 'info' : 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <>
      <View style={styles.filters}>
        {FILTERS.map((k) => (
          <Chip key={k} label={t(`admin.prod.filters.${k}`)} selected={filter === k} onPress={() => setFilter(k)} testID={`prod-filter-${k}`} />
        ))}
      </View>
      <View style={styles.filters}>
        <Button title={category?.name ?? t('admin.prod.allCategories')} variant="outline" size="sm" fullWidth={false} iconRight="chevron-down" onPress={() => setPicking('category')} testID="prod-by-category" />
        <Button title={store?.name ?? t('admin.prod.allStores')} variant="outline" size="sm" fullWidth={false} iconRight="chevron-down" onPress={() => setPicking('store')} testID="prod-by-store" />
      </View>
      <View style={styles.search}>
        <SearchBar value={text} onChangeText={setText} placeholder={t('admin.prod.search')} testID="admin-product-search" />
      </View>
      <AdminList
        query={list}
        items={items}
        empty={{ icon: 'pricetags-outline', title: t('admin.prod.empty') }}
        renderRow={(p) => (
          <AdminRow
            title={p.name}
            subtitle={[p.brand, p.sizesCount ? t('product.sizesCount', { count: p.sizesCount }) : p.unitLabel, p.categoryName, p.isCustom ? t('admin.prod.addedBy', { store: p.storeName }) : t('admin.prod.inStores', { count: p.storesCount })].filter(Boolean).join(', ')}
            left={<Thumb uri={p.imageUrl} />}
            pill={p.blocked ? <Chip label={t('admin.prod.hidden')} tone="danger" /> : p.possibleDuplicate ? <Chip label={t('admin.prod.duplicate')} tone="accent" /> : p.isCustom ? <Chip label={t('admin.prod.shopAdded')} tone="neutral" /> : null}
            meta={priceLabel(p)}
            onPress={() => navigation.navigate('AdminProductDetail', { id: p.productId })}
            testID={`product-${p.productId}`}
            right={
              p.blocked ? (
                <Button title={t('admin.prod.restore')} size="sm" variant="outline" fullWidth={false} loading={setProductBlocked.isPending && setProductBlocked.variables?.productId === p.productId} onPress={() => set(p, false)} testID={`restore-${p.productId}`} />
              ) : (
                <Button title={t('admin.prod.hide')} size="sm" variant="ghost" fullWidth={false} onPress={() => setBlocking(p)} testID={`hide-${p.productId}`} />
              )
            }
          />
        )}
      />
      <ReasonSheet
        visible={Boolean(blocking)}
        title={t('admin.prod.hideTitle', { name: blocking?.name ?? '' })}
        body={t('admin.prod.hideBody') + (blocking?.sizesCount ? ` ${t('admin.prod.coversSizes', { count: blocking.sizesCount })}` : '')}
        confirmLabel={t('admin.prod.hide')}
        presets={['unsafe', 'misleading', 'notAllowed']}
        busy={setProductBlocked.isPending}
        onConfirm={(reason) => set(blocking, true, reason)}
        onClose={() => setBlocking(null)}
        testID="hide-product"
      />
      <PickerSheet
        visible={picking === 'category'}
        title={t('admin.prod.byCategory')}
        options={[{ id: null, name: t('admin.prod.allCategories') }, ...(categories.data || [])]}
        value={category?.id}
        onSelect={(o) => {
          setCategory(o.id ? o : null);
          setPicking(null);
        }}
        onClose={() => setPicking(null)}
        testID="pick-category"
      />
      <PickerSheet
        visible={picking === 'store'}
        title={t('admin.prod.byStore')}
        options={[...(storeQ ? [] : [{ id: null, name: t('admin.prod.allStores') }]), ...flattenPages(stores.data)]}
        value={store?.id}
        loading={stores.isLoading}
        search={{ value: storeText, onChange: setStoreText }}
        onSelect={(o) => {
          setStore(o.id ? { id: o.id, name: o.name } : null);
          setPicking(null);
        }}
        onClose={() => setPicking(null)}
        testID="pick-store"
      />
    </>
  );
}

export default function AdminCatalogueScreen({ navigation, route }) {
  const { t } = useTranslation();
  const { tab: wanted, storeId, storeName } = route?.params || {};
  const [tab, setTab] = useState(wanted ?? 'products');
  const initialStore = useMemo(() => (storeId ? { id: storeId, name: storeName || storeId } : null), [storeId, storeName]);
  useEffect(() => {
    if (wanted) Promise.resolve().then(() => setTab(wanted));
  }, [wanted, route?.params]);
  return (
    <AdminPage title={t('admin.products')} subtitle={t('admin.cat.pageHint')}>
      <AdminTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'products', label: t('admin.prod.tab') },
          { key: 'categories', label: t('admin.cat.tab') },
        ]}
      />
      {tab === 'categories' ? <Categories /> : <Products navigation={navigation} initialStore={initialStore} />}
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hint: { marginBottom: spacing.md },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, flexWrap: 'wrap' },
  catText: { flexGrow: 1, flexShrink: 1, flexBasis: 140 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  addRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginTop: spacing.lg, maxWidth: 560 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  search: { marginBottom: spacing.md, maxWidth: 520 },
});

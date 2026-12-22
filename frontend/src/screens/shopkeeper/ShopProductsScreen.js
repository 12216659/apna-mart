// Shop products (F7): search; filters (visible / hidden / in stock / low stock / out of stock) and
// category; per-product visibility switch, "Add stock", tap to edit, "Add product".
// Prices, stock and stock status shown are the backend's. params: { filter? } (from the dashboard)
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, BottomSheet, Button, Chip, ConfirmDialog, Header, ImageWithFallback, Screen, SearchBar, SkeletonStoreRow, useToast } from '../../components/common';
import StockBadge from '../../components/product/StockBadge';
import useDebounce from '../../hooks/useDebounce';
import { flattenPages, useCategories } from '../../hooks/useCatalog';
import { useShopMutations, useShopProducts } from '../../hooks/useShop';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency } from '../../utils/format';
import { colors, pastelFor, radius, spacing } from '../../theme';

// [key, query]
export const PRODUCT_FILTERS = [
  ['all', {}],
  ['lowOrOut', { lowStock: true }], // opened from the dashboard; its chip shows only while selected
  ['active', { status: 'active' }],
  ['inactive', { status: 'inactive' }],
  ['in', { stock: 'in' }],
  ['low', { stock: 'low' }],
  ['out', { stock: 'out' }],
];

/** Stock of a product with several sizes: says how many sizes on sale are low or out. */
function SizesStock({ sizes }) {
  const { t } = useTranslation();
  const onSale = sizes.filter((s) => s.isActive);
  const list = onSale.length ? onSale : sizes;
  const low = list.filter((s) => s.isLowStock || s.stockStatus !== 'in_stock').length;
  if (list.every((s) => s.stockStatus === 'out_of_stock')) return <StockBadge status="out_of_stock" />;
  return low ? <Chip label={t('shop.sizes.needStock', { count: low })} tone="accent" icon="alert-circle-outline" /> : <StockBadge status="in_stock" />;
}
const priceRange = (sizes) => {
  const prices = sizes.map((s) => s.price);
  return [...new Set([Math.min(...prices), Math.max(...prices)])].map((n) => formatCurrency(n)).join(' – ');
};
/** On sale when any size is. */
const isOnSale = (p) => (p.sizes?.length ? p.sizes.some((s) => s.isActive) : p.isActive);

export function ShopProductRow({ product, onPress, right, footer }) {
  const { t } = useTranslation();
  const sizes = product.sizes || [];
  const visible = isOnSale(product);
  return (
    <View style={styles.item}>
      <View style={styles.row}>
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={product.name} style={({ pressed }) => [styles.info, pressed && styles.pressed]}>
          <View style={[styles.img, { backgroundColor: pastelFor(product.productId) }, !visible && styles.dim]}>
            <ImageWithFallback uri={product.imageUrl} style={styles.imgInner} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
          </View>
          <View style={styles.flex}>
            <AppText variant="bodyMedium" numberOfLines={2} color={visible ? colors.textPrimary : colors.textSecondary}>
              {product.name}
            </AppText>
            <AppText variant="caption" color={colors.textSecondary}>
              {(sizes.length ? [t('shop.sizes.count', { count: sizes.length }), priceRange(sizes)] : [product.unitLabel, formatCurrency(product.price)]).join(' · ')}
            </AppText>
            <View style={styles.badges}>
              {sizes.length ? <SizesStock sizes={sizes} /> : <StockBadge status={product.stockStatus} available={product.availableQuantity} />}
            </View>
          </View>
        </Pressable>
        {right}
      </View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

export default function ShopProductsScreen({ navigation, route }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  const [filter, setFilter] = useState(route.params?.filter ?? 'all');
  const [categoryIds, setCategoryIds] = useState([]); // several categories may be chosen; none = all
  // Follow the filter sent by the dashboard (render-time adjustment, no effect).
  const [seen, setSeen] = useState(route.params);
  if (route.params !== seen) {
    setSeen(route.params);
    if (route.params?.filter) {
      setFilter(route.params.filter);
      setCategoryIds([]);
      setText('');
    }
  }
  const categories = useCategories();
  const query = PRODUCT_FILTERS.find(([k]) => k === filter)[1];
  const products = useShopProducts({ q, ...query, categoryId: categoryIds.join(',') || undefined });
  const { saveProduct } = useShopMutations();
  const list = flattenPages(products.data);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [confirmHide, setConfirmHide] = useState(null); // product waiting for "Yes" before it is hidden
  const activeFilters = (filter !== 'all' ? 1 : 0) + categoryIds.length;
  const toggleCategory = (id) => setCategoryIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const clearFilters = () => {
    setFilter('all');
    setCategoryIds([]);
  };

  const addProduct = () => {
    if (filter === 'lowOrOut') setFilter('all'); // so the new product is in the list afterwards
    navigation.navigate('ProductForm');
  };

  const toggle = async (p) => {
    try {
      const isActive = !isOnSale(p);
      await saveProduct.mutateAsync({ id: p.id, ...(p.sizes?.length ? { sizes: p.sizes.map((s) => ({ id: s.id, isActive })) } : { isActive }) });
      toast.show(!isActive ? t('shop.products.hidden', { name: p.name }) : t('shop.products.shown', { name: p.name }), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title={t('shop.products.title')}
        right={<Button title={t('shop.products.add')} icon="add" size="sm" fullWidth={false} onPress={addProduct} testID="product-add" />}
      />
      <View style={styles.searchWrap}>
        <SearchBar
          value={text}
          onChangeText={setText}
          placeholder={t('shop.products.search')}
          muted
          testID="product-search"
          onFilterPress={() => setFiltersOpen(true)}
          filterCount={activeFilters}
          filterTestID="product-filters-open"
        />
      </View>
      <BottomSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t('common.filter')}
        footer={
          <View style={styles.sheetActions}>
            <View style={styles.flex}>
              <Button title={t('common.clear')} variant="outline" onPress={clearFilters} disabled={!activeFilters} testID="product-filters-clear" />
            </View>
            <View style={styles.flex}>
              <Button title={t('common.done')} onPress={() => setFiltersOpen(false)} testID="product-filters-done" />
            </View>
          </View>
        }
      >
        <AppText variant="bodyMedium" style={styles.sheetHeading}>
          {t('shop.products.filterStatus')}
        </AppText>
        <View style={styles.chipWrap}>
          {PRODUCT_FILTERS.filter(([f]) => f !== 'lowOrOut' || filter === f).map(([f]) => (
            <Chip key={f} label={t(`shop.products.filters.${f}`)} selected={filter === f} onPress={() => setFilter(f)} testID={`product-filter-${f}`} />
          ))}
        </View>
        {categories.data?.length ? (
          <>
            <AppText variant="bodyMedium" style={styles.sheetHeading}>
              {t('shop.products.filterCategory')}
            </AppText>
            <View style={styles.chipWrap}>
              <Chip label={t('shop.products.allCategories')} selected={!categoryIds.length} onPress={() => setCategoryIds([])} testID="product-cat-all" />
              {categories.data.map((c) => (
                <Chip key={c.id} label={c.name} selected={categoryIds.includes(c.id)} onPress={() => toggleCategory(c.id)} testID={`product-cat-${c.id}`} />
              ))}
            </View>
          </>
        ) : null}
      </BottomSheet>
      <AsyncContent
        loading={products.isLoading}
        error={products.error}
        onRetry={products.refetch}
        isEmpty={!list.length}
        loadingView={
          <View>
            <SkeletonStoreRow />
            <SkeletonStoreRow />
          </View>
        }
        empty={
          q
            ? { icon: 'search-outline', title: t('store.noProductsSearch', { q }), body: '' }
            : filter !== 'all' || categoryIds.length
              ? { icon: 'funnel-outline', title: t('shop.products.noneForFilter'), body: '' }
              : { icon: 'pricetags-outline', title: t('shop.products.empty'), body: '', actionLabel: t('shop.products.add'), onAction: () => navigation.navigate('ProductForm') }
        }
      >
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          refreshing={products.isRefetching && !products.isFetchingNextPage}
          onRefresh={products.refetch}
          onEndReachedThreshold={0.4}
          onEndReached={() => products.hasNextPage && !products.isFetchingNextPage && products.fetchNextPage()}
          ListFooterComponent={products.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <ShopProductRow
              product={item}
              onPress={() => navigation.navigate('ProductForm', { id: item.id })}
              footer={
                <View style={styles.rowActions}>
                  <Button
                    title={t('shop.products.update')}
                    icon="create-outline"
                    size="sm"
                    variant="outline"
                    fullWidth={false}
                    onPress={() => navigation.navigate('ProductForm', { id: item.id })}
                    testID={`product-edit-${item.id}`}
                  />
                </View>
              }
              right={
                <View style={styles.switchCol}>
                  <Switch
                    value={isOnSale(item)}
                    onValueChange={() => (isOnSale(item) ? setConfirmHide(item) : toggle(item))}
                    disabled={saveProduct.isPending || item.isBlocked}
                    trackColor={{ true: colors.primary, false: colors.border }}
                    thumbColor={colors.surface} activeThumbColor={colors.surface}
                    accessibilityLabel={t('shop.products.visibleNamed', { name: item.name })}
                  />
                  <AppText variant="micro" color={colors.textSecondary}>
                    {item.isBlocked ? t('shop.products.blocked') : isOnSale(item) ? t('shop.products.visible') : t('shop.products.hiddenShort')}
                  </AppText>
                </View>
              }
            />
          )}
        />
      </AsyncContent>
      <ConfirmDialog
        visible={Boolean(confirmHide)}
        title={t('shop.products.hideTitle', { name: confirmHide?.name })}
        message={t('shop.products.hideBody')}
        confirmLabel={t('common.yes')}
        cancelLabel={t('common.no')}
        destructive
        onCancel={() => setConfirmHide(null)}
        onConfirm={() => {
          const p = confirmHide;
          setConfirmHide(null);
          toggle(p);
        }}
      />
    </Screen>
  );
}

/** Product photo box in each row (the Update button lines up after it). */
const IMAGE_SIZE = 92;

const styles = StyleSheet.create({
  searchWrap: { marginBottom: spacing.md },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sheetHeading: { marginTop: spacing.lg, marginBottom: spacing.sm },
  sheetActions: { flexDirection: 'row', gap: spacing.md },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  item: { paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  footer: { marginTop: spacing.sm, paddingLeft: IMAGE_SIZE + spacing.md }, // lines up with the name
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  info: { flex: 1, flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  pressed: { opacity: 0.8 },
  img: { width: IMAGE_SIZE, height: IMAGE_SIZE, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, // big enough to recognise the product at a glance
  imgInner: { width: '90%', height: '90%' },
  dim: { opacity: 0.45 },
  flex: { flex: 1 },
  badges: { flexDirection: 'row', marginTop: spacing.xs },
  switchCol: { alignItems: 'center', gap: 2 },
});

// Shop products (F7): search; filters (visible / hidden / in stock / low stock / out of stock) and
// category; per-product visibility switch, "Add stock" (same sheet as Inventory), tap to edit,
// "Add product". Prices, stock and stock status shown are the backend's.
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Button, Chip, Header, ImageWithFallback, Screen, SearchBar, SkeletonStoreRow, useToast } from '../../components/common';
import StockBadge from '../../components/product/StockBadge';
import StockAdjustSheet from '../../components/shop/StockAdjustSheet';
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
  ['active', { status: 'active' }],
  ['inactive', { status: 'inactive' }],
  ['in', { stock: 'in' }],
  ['low', { stock: 'low' }],
  ['out', { stock: 'out' }],
];

export function ShopProductRow({ product, onPress, right, footer }) {
  return (
    <View style={styles.item}>
      <View style={styles.row}>
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={product.name} style={({ pressed }) => [styles.info, pressed && styles.pressed]}>
          <View style={[styles.img, { backgroundColor: pastelFor(product.productId) }, !product.isActive && styles.dim]}>
            <ImageWithFallback uri={product.imageUrl} style={styles.imgInner} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
          </View>
          <View style={styles.flex}>
            <AppText variant="bodyMedium" numberOfLines={2} color={product.isActive ? colors.textPrimary : colors.textSecondary}>
              {product.name}
            </AppText>
            <AppText variant="caption" color={colors.textSecondary}>
              {[product.unitLabel, formatCurrency(product.price)].join(' · ')}
            </AppText>
            <View style={styles.badges}>
              <StockBadge status={product.stockStatus} available={product.availableQuantity} />
            </View>
          </View>
        </Pressable>
        {right}
      </View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

export default function ShopProductsScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  const [filter, setFilter] = useState('all');
  const [categoryId, setCategoryId] = useState(null);
  const [stockFor, setStockFor] = useState(null);
  const categories = useCategories();
  const query = PRODUCT_FILTERS.find(([k]) => k === filter)[1];
  const products = useShopProducts({ q, ...query, categoryId: categoryId || undefined });
  const { saveProduct } = useShopMutations();
  const list = flattenPages(products.data);

  const toggle = async (p) => {
    try {
      await saveProduct.mutateAsync({ id: p.id, isActive: !p.isActive });
      toast.show(p.isActive ? t('shop.products.hidden', { name: p.name }) : t('shop.products.shown', { name: p.name }), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title={t('shop.products.title')}
        right={<Button title={t('shop.products.add')} icon="add" size="sm" fullWidth={false} onPress={() => navigation.navigate('ProductForm')} testID="product-add" />}
      />
      <SearchBar value={text} onChangeText={setText} placeholder={t('shop.products.search')} muted testID="product-search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={styles.filterBar}>
        {PRODUCT_FILTERS.map(([f]) => (
          <Chip key={f} label={t(`shop.products.filters.${f}`)} selected={filter === f} onPress={() => setFilter(f)} testID={`product-filter-${f}`} />
        ))}
      </ScrollView>
      {categories.data?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={styles.categoryBar}>
          <Chip label={t('shop.products.allCategories')} selected={!categoryId} onPress={() => setCategoryId(null)} testID="product-cat-all" />
          {categories.data.map((c) => (
            <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} testID={`product-cat-${c.id}`} />
          ))}
        </ScrollView>
      ) : null}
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
            : filter !== 'all' || categoryId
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
                  <Button title={t('shop.products.addStock')} icon="add" size="sm" fullWidth={false} onPress={() => setStockFor(item)} testID={`product-stock-${item.id}`} />
                </View>
              }
              right={
                <View style={styles.switchCol}>
                  <Switch
                    value={item.isActive}
                    onValueChange={() => toggle(item)}
                    disabled={saveProduct.isPending || item.isBlocked}
                    trackColor={{ true: colors.primary, false: colors.border }}
                    thumbColor={colors.surface} activeThumbColor={colors.surface}
                    accessibilityLabel={t('shop.products.visibleNamed', { name: item.name })}
                  />
                  <AppText variant="micro" color={colors.textSecondary}>
                    {item.isBlocked ? t('shop.products.blocked') : item.isActive ? t('shop.products.visible') : t('shop.products.hiddenShort')}
                  </AppText>
                </View>
              }
            />
          )}
        />
      </AsyncContent>
      {stockFor ? <StockAdjustSheet key={stockFor.id} product={stockFor} onClose={() => setStockFor(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filterBar: { flexGrow: 0, flexShrink: 0, marginTop: spacing.md },
  categoryBar: { flexGrow: 0, flexShrink: 0, marginTop: spacing.sm, marginBottom: spacing.md },
  filters: { flexDirection: 'row', gap: spacing.sm },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  item: { paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  footer: { marginTop: spacing.sm, paddingLeft: 56 + spacing.md },
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  info: { flex: 1, flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  pressed: { opacity: 0.8 },
  img: { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  imgInner: { width: '80%', height: '80%' },
  dim: { opacity: 0.45 },
  flex: { flex: 1 },
  badges: { flexDirection: 'row', marginTop: spacing.xs },
  switchCol: { alignItems: 'center', gap: 2 },
});

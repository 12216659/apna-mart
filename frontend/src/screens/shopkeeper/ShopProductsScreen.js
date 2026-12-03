// Shop products (F7): search, Active / Inactive filter, per-product active switch (hides it from
// customers), tap to edit, "Add product". Prices and stock shown are the backend's.
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Button, Chip, Header, ImageWithFallback, Screen, SearchBar, SkeletonStoreRow, useToast } from '../../components/common';
import StockBadge from '../../components/product/StockBadge';
import useDebounce from '../../hooks/useDebounce';
import { flattenPages } from '../../hooks/useCatalog';
import { useShopMutations, useShopProducts } from '../../hooks/useShop';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency } from '../../utils/format';
import { colors, pastelFor, radius, spacing } from '../../theme';

const FILTERS = ['all', 'active', 'inactive'];

export function ShopProductRow({ product, onPress, right }) {
  return (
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
  );
}

export default function ShopProductsScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  const [filter, setFilter] = useState('all');
  const products = useShopProducts({ q, status: filter === 'all' ? undefined : filter });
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
      <Header title={t('shop.products.title')} right={<Button title={t('shop.products.add')} icon="add" size="sm" fullWidth={false} onPress={() => navigation.navigate('ProductForm')} testID="product-add" />} />
      <SearchBar value={text} onChangeText={setText} placeholder={t('shop.products.search')} muted testID="product-search" />
      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Chip key={f} label={t(`shop.products.filters.${f}`)} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
      </View>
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
        empty={q ? { icon: 'search-outline', title: t('store.noProductsSearch', { q }), body: '' } : { icon: 'pricetags-outline', title: t('shop.products.empty'), body: '', actionLabel: t('shop.products.add'), onAction: () => navigation.navigate('ProductForm') }}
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
              right={
                <View style={styles.switchCol}>
                  <Switch
                    value={item.isActive}
                    onValueChange={() => toggle(item)}
                    disabled={saveProduct.isPending || item.isBlocked}
                    trackColor={{ true: colors.primary, false: colors.border }}
                    thumbColor={colors.surface}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.md },
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  info: { flex: 1, flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  pressed: { opacity: 0.8 },
  img: { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  imgInner: { width: '80%', height: '80%' },
  dim: { opacity: 0.45 },
  flex: { flex: 1 },
  badges: { flexDirection: 'row', marginTop: spacing.xs },
  switchCol: { alignItems: 'center', gap: 2 },
});

// Inventory (F7): stock levels with a low-stock filter, and the "Adjust stock" sheet
// (components/shop/StockAdjustSheet). Every change is recorded in stock history. params: { lowStock?, adjust?: storeProductId }
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Button, Header, Screen, SearchBar, SegmentedTabs, SkeletonStoreRow } from '../../components/common';
import StockAdjustSheet from '../../components/shop/StockAdjustSheet';
import { ShopProductRow } from './ShopProductsScreen';
import useDebounce from '../../hooks/useDebounce';
import { flattenPages } from '../../hooks/useCatalog';
import { useShopProduct, useShopProducts } from '../../hooks/useShop';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { colors, spacing } from '../../theme';

export { signedChange } from '../../components/shop/StockAdjustSheet';

export default function ShopInventoryScreen({ navigation, route }) {
  const { t } = useTranslation();
  const [view, setView] = useState(route.params?.lowStock ? 'low' : 'all');
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  const [adjustId, setAdjustId] = useState(route.params?.adjust ?? null);
  // Follow params from the dashboard / product form (render-time adjustment, no effect).
  const [seen, setSeen] = useState(route.params);
  if (route.params !== seen) {
    setSeen(route.params);
    if (route.params?.lowStock) setView('low');
    if (route.params?.adjust) setAdjustId(route.params.adjust);
  }

  const products = useShopProducts({ q, status: 'active', lowStock: view === 'low' });
  const list = flattenPages(products.data);
  const fromList = list.find((p) => p.id === adjustId);
  const fetched = useShopProduct(adjustId && !fromList ? adjustId : null);
  const adjusting = fromList || fetched.data || null;

  const close = () => {
    setAdjustId(null);
    navigation.setParams({ adjust: undefined });
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('shop.inv.title')} />
      <SegmentedTabs
        value={view}
        onChange={setView}
        tabs={[
          { key: 'all', label: t('shop.inv.all') },
          { key: 'low', label: t('shop.inv.low') },
        ]}
      />
      <View style={styles.search}>
        <SearchBar value={text} onChangeText={setText} placeholder={t('shop.products.search')} muted />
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
        empty={view === 'low' ? { icon: 'checkmark-circle-outline', title: t('shop.dash.stockOk'), body: '' } : { icon: 'cube-outline', title: t('shop.products.empty'), body: '' }}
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
              onPress={() => setAdjustId(item.id)}
              right={
                <View style={styles.actions}>
                  <Button title={t('shop.inv.adjust')} size="sm" variant="secondary" fullWidth={false} onPress={() => setAdjustId(item.id)} testID={`adjust-${item.id}`} />
                  <AppText variant="label" color={colors.primary} onPress={() => navigation.navigate('StockHistory', { id: item.id, name: item.name })} accessibilityRole="link">
                    {t('shop.inv.history')}
                  </AppText>
                </View>
              }
            />
          )}
        />
      </AsyncContent>
      {adjusting ? <StockAdjustSheet key={adjusting.id} product={adjusting} onClose={close} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { marginVertical: spacing.md },
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  actions: { alignItems: 'center', gap: spacing.sm },
});

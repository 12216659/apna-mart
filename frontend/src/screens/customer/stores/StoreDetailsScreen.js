// Store details / shopping page. Store info, delivery-or-pickup choice, store search, category
// tabs, product grid with store-specific prices + stock, product bottom sheet, fixed cart bar.
// One cart = one store: adding from another store asks "Replace cart?" first.
// params: { storeId, productId? } – productId opens that product's quick-view sheet (links/notifications);
// tapping a product in the grid opens the full ProductDetails page, same as Home.
import { useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import {
  AppText,
  Avatar,
  CartButton,
  Chip,
  EmptyState,
  ErrorState,
  FavouriteButton,
  IconButton,
  ImageWithFallback,
  InlineAlert,
  SearchBar,
  SectionHeader,
  SegmentedTabs,
  Skeleton,
  SkeletonTileGrid,
} from '../../../components/common';
import ProductCard from '../../../components/product/ProductCard';
import ProductSheet from '../../../components/product/ProductSheet';
import CartSummaryBar from '../../../components/order/CartSummaryBar';
import DeliveryMethodSelector from '../../../components/store/DeliveryMethodSelector';
import OpenStatusBadge from '../../../components/store/OpenStatusBadge';
import StoreInfoPanel from '../../../components/store/StoreInfoPanel';
import useDebounce from '../../../hooks/useDebounce';
import useCartActions from '../../../hooks/useCartActions';
import useFavourites from '../../../hooks/useFavourites';
import { flattenPages, useStore, useStoreProduct, useStoreProducts } from '../../../hooks/useCatalog';
import { useCart } from '../../../context/CartContext';
import { useToast } from '../../../components/common/Toast';
import { SEARCH_DEBOUNCE_MS } from '../../../config/constants';
import { errorMessage } from '../../../utils/errorMessage';
import { formatDistance } from '../../../utils/format';
import { OnBrandContext } from '../../../components/common/layoutContext';
import { colors, pastelFor, radius, shadows, spacing } from '../../../theme';

// Product filters for this store (backend-applied: GET /stores/:id/products?inStock&sort).
const SORTS = [
  ['price_asc', 'search.sortPriceLow'],
  ['price_desc', 'search.sortPriceHigh'],
];

function fulfilmentOptions(store, t) {
  return [
    {
      method: 'delivery',
      available: store.delivery?.available,
      feeLabel: store.delivery?.feeLabel,
      description: store.delivery?.available ? store.delivery?.description : t('store.notOffered'),
    },
    {
      method: 'pickup',
      available: store.pickup?.available,
      feeLabel: null,
      description: store.pickup?.available ? store.pickup?.instructions : t('store.notOffered'),
    },
  ];
}

export default function StoreDetailsScreen({ navigation, route }) {
  const { storeId } = route.params;
  const { t } = useTranslation();
  const toast = useToast();
  const store = useStore(storeId);
  const cartState = useCart();
  const cart = useCartActions();
  const [categoryId, setCategoryId] = useState('all');
  const [query, setQuery] = useState('');
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState('relevance');
  const favourites = useFavourites();
  const q = useDebounce(query.trim(), SEARCH_DEBOUNCE_MS);
  const [preferred, setPreferred] = useState(null);
  const [sheetFor, setSheetFor] = useState(route.params?.productId ?? null);

  const products = useStoreProducts(storeId, {
    categoryId: categoryId === 'all' ? undefined : categoryId,
    q: q || undefined,
    inStock: inStock || undefined,
    sort: sort === 'relevance' ? undefined : sort,
  });
  const filtered = inStock || sort !== 'relevance';
  const clearFilters = () => {
    setInStock(false);
    setSort('relevance');
  };
  const list = flattenPages(products.data);
  const linked = useStoreProduct(storeId, sheetFor && !list.some((p) => p.productId === sheetFor) ? sheetFor : null);
  const sheetProduct = sheetFor ? list.find((p) => p.productId === sheetFor) || linked.data : null;

  const s = store.data;
  const here = cartState.cartFor(storeId); // this store's own cart
  const cartIsHere = here.itemCount > 0;
  const method = cartIsHere ? here.fulfilment : preferred || (s?.delivery?.available ? 'delivery' : 'pickup');
  const closed = s && !s.isOpen;

  const onMethod = async (m) => {
    if (!cartIsHere) return setPreferred(m);
    try {
      await cartState.setFulfilment(storeId, m);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  // The delivery/pickup choice travels with the add that creates this store's cart.
  const addProduct = (p) => cart.add(p, { fulfilment: cartIsHere ? undefined : method });

  if (store.isLoading) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.pad}>
          <Skeleton height={140} borderRadius={radius.xl} />
          <Skeleton width="60%" height={22} style={styles.gap} />
          <SkeletonTileGrid count={4} columns={2} />
        </View>
      </SafeAreaView>
    );
  }

  if (store.error) {
    const code = store.error.code;
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.pad}>
          <IconButton icon="chevron-back" onPress={() => navigation.goBack()} accessibilityLabel={t('common.back')} />
        </View>
        {code === 'STORE_OUT_OF_RANGE' || code === 'STORE_NOT_FOUND' || code === 'NOT_FOUND' ? (
          <EmptyState
            icon="storefront-outline"
            title={code === 'STORE_OUT_OF_RANGE' ? t('store.outOfRange') : t('store.notFound')}
            body=""
            actionLabel={t('home.changeLocation')}
            onAction={() => navigation.navigate('AddressList', { mode: 'select' })}
          />
        ) : (
          <ErrorState error={store.error} onRetry={store.refetch} />
        )}
      </SafeAreaView>
    );
  }

  const tabs = [{ key: 'all', label: t('store.allProducts') }, ...(s.categories || []).map((c) => ({ key: c.id, label: c.name }))];

  const header = (
    <View>
      <View style={styles.cover}>
        {s.coverUrl ? <ImageWithFallback uri={s.coverUrl} style={styles.fill} contentFit="cover" accessibilityLabel={s.name} /> : null}
        <View style={[styles.fill, styles.scrim]} />
        <OnBrandContext.Provider value>
          <StatusBar style="light" />
          <SafeAreaView edges={['top']} style={styles.coverBar}>
            <IconButton icon="chevron-back" onPress={() => navigation.goBack()} accessibilityLabel={t('common.back')} />
            <View style={styles.coverActions}>
              {favourites.enabled ? <FavouriteButton active={favourites.isFavourite('stores', s.id)} onToggle={() => favourites.toggle('stores', s)} name={s.name} testID="store-favourite" /> : null}
              <CartButton onPress={() => navigation.navigate('Cart')} />
            </View>
          </SafeAreaView>
        </OnBrandContext.Provider>
      </View>
      <View style={styles.pad}>
        <View style={[styles.identity, shadows.soft]}>
          <Avatar uri={s.logoUrl} name={s.name} size={64} background={pastelFor(s.id)} shape="square" />
          <View style={styles.identityText}>
            <AppText variant="h2" accessibilityRole="header" numberOfLines={2}>
              {s.name}
            </AppText>
            <View style={styles.metaRow}>
              <OpenStatusBadge isOpen={s.isOpen} availability={s.availability} />
              <AppText variant="bodySm" color={colors.textSecondary}>
                {[s.category, s.distanceMetres != null ? formatDistance(s.distanceMetres) : null]
                  .filter(Boolean)
                  .map((x) => ` · ${x}`)
                  .join('')}
              </AppText>
              {s.rating != null ? (
                <AppText variant="bodySm" color={colors.textSecondary}>
                  {` · ★ ${Number(s.rating).toFixed(1)}${s.ratingCount != null ? ` (${s.ratingCount})` : ''}`}
                </AppText>
              ) : null}
            </View>
          </View>
        </View>

        {closed ? <InlineAlert tone="warning" message={s.availability === 'temporarily_unavailable' ? t('store.unavailableBanner') : t('store.closedBanner')} style={styles.gap} /> : null}

        <StoreInfoPanel store={s} />

        <SectionHeader title={t('store.fulfilment')} />
        <DeliveryMethodSelector options={fulfilmentOptions(s, t)} value={method} onChange={onMethod} />

        <View style={styles.search}>
          <SearchBar value={query} onChangeText={setQuery} placeholder={t('store.searchInStore')} elevated testID="store-search" />
        </View>
        <SegmentedTabs tabs={tabs} value={categoryId} onChange={setCategoryId} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filters}>
          <Chip label={t('search.inStockOnly')} icon="checkmark-circle-outline" selected={inStock} onPress={() => setInStock((v) => !v)} testID="filter-in-stock" />
          {SORTS.map(([key, label]) => (
            <Chip key={key} label={t(label)} selected={sort === key} onPress={() => setSort((cur) => (cur === key ? 'relevance' : key))} testID={`sort-${key}`} />
          ))}
        </ScrollView>
      </View>
    </View>
  );

  const showBar = cartIsHere;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <FlatList
        data={products.isLoading ? [] : list}
        keyExtractor={(p) => p.id}
        numColumns={2}
        ListHeaderComponent={header}
        columnWrapperStyle={styles.columns}
        contentContainerStyle={[styles.list, showBar && styles.listWithBar]}
        onEndReachedThreshold={0.5}
        onEndReached={() => products.hasNextPage && !products.isFetchingNextPage && products.fetchNextPage()}
        ListEmptyComponent={
          products.isLoading ? (
            <View style={styles.pad}>
              <SkeletonTileGrid count={4} columns={2} />
            </View>
          ) : products.error ? (
            <ErrorState error={products.error} onRetry={products.refetch} />
          ) : (
            <EmptyState
              icon={filtered ? 'filter-outline' : 'basket-outline'}
              title={q ? t('store.noProductsSearch', { q }) : filtered ? t('store.noProductsFiltered') : t('store.noProducts')}
              body=""
              actionLabel={filtered ? t('stores.clearFilters') : undefined}
              onAction={filtered ? clearFilters : undefined}
            />
          )
        }
        ListFooterComponent={products.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} accessibilityLabel={t('store.loadMore')} /> : null}
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <ProductCard
              id={item.productId}
              name={item.name}
              unitLabel={item.unitLabel}
              imageUrl={item.imageUrl}
              price={item.price}
              mrp={item.mrp}
              outOfStock={item.stockStatus === 'out_of_stock'}
              addDisabled={closed}
              maxQuantity={Math.min(item.availableQuantity, item.maxPerOrder ?? Infinity)}
              variants={item.variants}
              quantityInCart={cart.quantityOf(item)}
              busy={cart.isBusy(item)}
              onPress={() =>
                navigation.navigate('ProductDetails', {
                  storeId: item.storeId ?? storeId,
                  productId: item.productId,
                })
              }
              onAdd={() => addProduct(item)}
              onIncrement={() => cart.increment(item)}
              onDecrement={() => cart.decrement(item)}
            />
          </View>
        )}
      />

      {showBar ? (
        <SafeAreaView edges={['bottom']} style={styles.bar}>
          <CartSummaryBar itemCount={here.itemCount} subtotal={here.subtotal} storeName={here.store?.name} onPress={() => navigation.navigate('ShopCart', { storeId })} />
        </SafeAreaView>
      ) : null}

      <ProductSheet
        product={sheetProduct}
        visible={Boolean(sheetProduct)}
        onClose={() => setSheetFor(null)}
        quantityInCart={sheetProduct ? cart.quantityOf(sheetProduct) : 0}
        busy={sheetProduct ? cart.isBusy(sheetProduct) : false}
        disabled={closed}
        onAdd={() => addProduct(sheetProduct)}
        onIncrement={() => cart.increment(sheetProduct)}
        onDecrement={() => cart.decrement(sheetProduct)}
        onViewDetails={() => {
          const target = sheetProduct;
          setSheetFor(null);
          navigation.navigate('ProductDetails', {
            storeId: target.storeId,
            productId: target.productId,
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  pad: { paddingHorizontal: spacing.screen },
  gap: { marginTop: spacing.lg },
  cover: {
    height: 196,
    backgroundColor: colors.headerTop,
    overflow: 'hidden',
    borderBottomLeftRadius: radius.header,
    borderBottomRightRadius: radius.header,
  },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  scrim: { backgroundColor: colors.coverScrim },
  coverBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
  },
  coverActions: { flexDirection: 'row', gap: spacing.sm },
  filterScroll: {
    flexGrow: 0,
    marginHorizontal: -spacing.screen,
    marginTop: spacing.sm,
  },
  filters: {
    gap: spacing.sm,
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.xs,
  },
  identity: {
    marginTop: -56,
    marginBottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
  },
  identityText: { flex: 1 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: spacing.xs,
  },
  search: { marginTop: spacing.xl },
  list: {
    paddingBottom: spacing.xxxl,
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },
  listWithBar: { paddingBottom: 120 },
  columns: { paddingHorizontal: spacing.screen - spacing.xs },
  cell: { flex: 1 / 2, padding: spacing.xs },
  more: { marginVertical: spacing.lg },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});

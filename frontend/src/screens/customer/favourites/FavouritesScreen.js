// Favourites tab (F5): saved products (store-specific) and saved stores, from GET /favourites.
// Items whose store doesn't serve the selected location stay listed but can't be ordered; the
// backend marks them `inRange: false`. Hearts remove items instantly (optimistic).
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AsyncContent, Card, CartButton, FavouriteButton, Header, Screen, SegmentedTabs, SkeletonStoreRow } from '../../../components/common';
import ProductRow from '../../../components/product/ProductRow';
import StoreCard from '../../../components/store/StoreCard';
import useCartActions from '../../../hooks/useCartActions';
import { onlyThisSize } from '../../../utils/sizes';
import useFavourites from '../../../hooks/useFavourites';
import { spacing } from '../../../theme';

export function productUnavailableReason(p, t) {
  if (p.inRange === false) return t('favourites.outOfRange');
  if (p.storeIsOpen === false) return t('cart.storeClosed');
  return null;
}

export default function FavouritesScreen({ navigation }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('products');
  const favourites = useFavourites();
  const cart = useCartActions();
  const { stores } = favourites.data;
  const products = favourites.data.products.map(onlyThisSize); // a saved item is one exact size
  const list = tab === 'products' ? products : stores;

  const empty =
    tab === 'products'
      ? { icon: 'heart-outline', title: t('favourites.emptyProducts'), body: t('favourites.emptyProductsBody'), actionLabel: t('product.browseStores'), onAction: () => navigation.navigate('StoresTab') }
      : { icon: 'heart-outline', title: t('favourites.emptyStores'), body: t('favourites.emptyStoresBody'), actionLabel: t('product.browseStores'), onAction: () => navigation.navigate('StoresTab') };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('favourites.title')} right={<CartButton onPress={() => navigation.navigate('Cart')} />} />
      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'products', label: products.length ? `${t('favourites.products')} (${products.length})` : t('favourites.products') },
          { key: 'stores', label: stores.length ? `${t('favourites.stores')} (${stores.length})` : t('favourites.stores') },
        ]}
      />
      <AsyncContent
        loading={favourites.isLoading}
        error={favourites.error}
        onRetry={favourites.refetch}
        isEmpty={!list.length}
        loadingView={
          <View>
            <SkeletonStoreRow />
            <SkeletonStoreRow />
            <SkeletonStoreRow />
          </View>
        }
        empty={empty}
      >
        <FlatList
          data={list}
          keyExtractor={(item) => `${tab}:${item.id}`}
          contentContainerStyle={styles.list}
          refreshing={favourites.isRefetching}
          onRefresh={favourites.refetch}
          renderItem={({ item }) =>
            tab === 'products' ? (
              <ProductRow
                product={item}
                quantityInCart={cart.quantityOf(item)}
                busy={cart.isBusy(item)}
                unavailableLabel={productUnavailableReason(item, t)}
                onPress={() => navigation.navigate('ProductDetails', { storeId: item.storeId, productId: item.productId })}
                onAdd={() => cart.add(item)}
                onIncrement={() => cart.increment(item)}
                onDecrement={() => cart.decrement(item)}
                accessory={<FavouriteButton active onToggle={() => favourites.toggle('products', item)} name={item.name} variant="plain" size={36} />}
              />
            ) : (
              <Card padded={false} style={styles.card}>
                <View style={styles.storeRow}>
                  <View style={styles.flex}>
                    <StoreCard {...item} note={item.inRange === false ? t('favourites.outOfRange') : null} onPress={() => navigation.navigate('StoreDetails', { storeId: item.id })} />
                  </View>
                  <FavouriteButton active onToggle={() => favourites.toggle('stores', item)} name={item.name} variant="plain" size={36} style={styles.heart} />
                </View>
              </Card>
            )
          }
        />
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 96, paddingTop: spacing.sm }, // room for the floating cart bar
  card: { marginBottom: spacing.md },
  storeRow: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: spacing.lg, paddingRight: spacing.xs },
  flex: { flex: 1 },
  heart: { marginTop: spacing.md },
});

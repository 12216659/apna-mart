// Customer Home (reference: centre phone). Everything shown comes from GET /home for the
// selected point; no ratings, delivery times or stock are invented when absent.
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import {
  AppText,
  BannerCarousel,
  Card,
  CartButton,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Illustration,
  LocationBar,
  SearchBar,
  SectionHeader,
  Skeleton,
  SkeletonStoreRow,
  SkeletonTileGrid,
} from '../../../components/common';
import CategoryTile from '../../../components/product/CategoryTile';
import ProductCard from '../../../components/product/ProductCard';
import StoreCard from '../../../components/store/StoreCard';
import RadiusNotice from '../../../components/store/RadiusNotice';
import { useHome } from '../../../hooks/useCatalog';
import useCartActions from '../../../hooks/useCartActions';
import { useNotifications } from '../../../context/NotificationContext';
import { categoryIcon } from '../../../utils/categoryIcon';
import { colors, radius, spacing } from '../../../theme';

function Header({ navigation }) {
  const { t } = useTranslation();
  const { unreadCount } = useNotifications();
  return (
    <SafeAreaView edges={['top']} style={styles.header}>
      <View style={styles.topRow}>
        <LocationBar onPress={() => navigation.navigate('AddressList', { mode: 'select' })} />
        <View style={styles.actions}>
          <IconButton icon="notifications-outline" variant="onDark" size={40} badge={unreadCount || undefined} onPress={() => navigation.navigate('Notifications')} accessibilityLabel={t('home.notifications')} />
          <CartButton onDark onPress={() => navigation.navigate('Cart')} testID="home-cart" />
        </View>
      </View>
      <SearchBar onPress={() => navigation.navigate('Search')} placeholder={t('home.searchPlaceholder')} testID="home-search" />
      <AppText variant="h1" color={colors.textOnPrimary} style={styles.headline} accessibilityRole="header">
        {t('home.headline')}
      </AppText>
    </SafeAreaView>
  );
}

function LoadingBody() {
  return (
    <View style={styles.body}>
      <Skeleton width="45%" height={20} style={styles.skTitle} />
      <SkeletonTileGrid count={8} />
      <Skeleton height={128} borderRadius={radius.lg} style={styles.skBanner} />
      <SkeletonStoreRow />
      <SkeletonStoreRow />
    </View>
  );
}

export default function HomeScreen({ navigation }) {
  const { t } = useTranslation();
  const home = useHome();
  const cart = useCartActions();
  const data = home.data;
  const noStores = data && !data.nearbyStores?.length;

  const openStore = (storeId) => navigation.navigate('StoreDetails', { storeId });
  const openProduct = (storeId, productId) => navigation.navigate('ProductDetails', { storeId, productId });
  const openCategory = (c) => navigation.navigate('StoresTab', { categoryId: c.id });

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={home.refetch} tintColor={colors.primary} />}
      >
        <Header navigation={navigation} />

        {home.isLoading ? (
          <LoadingBody />
        ) : home.error ? (
          <ErrorState error={home.error} onRetry={home.refetch} />
        ) : noStores ? (
          <View style={styles.body}>
            <View style={styles.center}>
              <Illustration scene="stores" size={180} />
            </View>
            <EmptyState
              icon="storefront-outline"
              title={t('home.noStoresTitle')}
              body={t('home.noStoresBody')}
              actionLabel={t('home.changeLocation')}
              onAction={() => navigation.navigate('AddressList', { mode: 'select' })}
            />
          </View>
        ) : (
          <View style={styles.body}>
            <RadiusNotice />

            <SectionHeader title={t('home.shopByCategory')} onAction={() => navigation.navigate('Categories')} />
            <View style={styles.grid}>
              {(data.categories || []).slice(0, 8).map((c) => (
                <CategoryTile key={c.id} id={c.id} name={c.name} imageUrl={c.imageUrl} isNew={c.isNew} fallbackIcon={categoryIcon(c.slug)} onPress={() => openCategory(c)} />
              ))}
            </View>

            {data.banners?.length ? (
              <View style={styles.banners}>
                <BannerCarousel banners={data.banners} onPress={(b) => b.target?.type === 'category' && openCategory({ id: b.target.id })} />
              </View>
            ) : null}

            <SectionHeader title={t('home.nearbyStores')} onAction={() => navigation.navigate('StoresTab')} />
            <Card padded={false} style={styles.storeCard}>
              {data.nearbyStores.slice(0, 5).map((s, i) => (
                <View key={s.id} style={i > 0 && styles.divider}>
                  <StoreCard {...s} onPress={() => openStore(s.id)} />
                </View>
              ))}
            </Card>

            {data.popularProducts?.length ? (
              <>
                <SectionHeader title={t('home.popularProducts')} />
                <FlatList
                  horizontal
                  data={data.popularProducts}
                  keyExtractor={(p) => p.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.products}
                  renderItem={({ item }) => (
                    <View style={styles.productWrap}>
                      <ProductCard
                        id={item.productId}
                        name={item.name}
                        unitLabel={`${item.unitLabel} · ${item.storeName}`}
                        imageUrl={item.imageUrl}
                        price={item.price}
                        mrp={item.mrp}
                        outOfStock={item.stockStatus === 'out_of_stock'}
                        maxQuantity={Math.min(item.availableQuantity, item.maxPerOrder ?? Infinity)}
                        quantityInCart={cart.quantityOf(item)}
                        busy={cart.isBusy(item)}
                        onPress={() => openProduct(item.storeId, item.productId)}
                        onAdd={() => cart.add(item)}
                        onIncrement={() => cart.increment(item)}
                        onDecrement={() => cart.decrement(item)}
                      />
                    </View>
                  )}
                />
              </>
            ) : null}
          </View>
        )}
      </ScrollView>
      <ConfirmDialog {...cart.switchDialog} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingBottom: spacing.xxxl },
  header: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.md, gap: spacing.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headline: { marginTop: spacing.lg },
  body: { paddingHorizontal: spacing.screen, paddingTop: spacing.lg, width: '100%', maxWidth: 900, alignSelf: 'center' },
  center: { alignItems: 'center', marginTop: spacing.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs },
  banners: { marginTop: spacing.xl },
  storeCard: { paddingHorizontal: spacing.lg },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  products: { gap: spacing.md, paddingRight: spacing.screen },
  productWrap: { width: 164 },
  skTitle: { marginTop: spacing.lg, marginBottom: spacing.md },
  skBanner: { marginVertical: spacing.xl },
});

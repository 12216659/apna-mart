// Customer Home (identity v2, quick-commerce layout): teal header with location + cart, a search
// bar that stays pinned while scrolling (cycling the backend's popular searches), offers, category
// grid, "Popular near you" product rail with ADD buttons, and nearby stores. Everything shown comes
// from GET /home for the selected point; no ratings, delivery times or stock are invented.
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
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
import { useHome, usePopularSearches } from '../../../hooks/useCatalog';
import useCartActions from '../../../hooks/useCartActions';
import { useNotifications } from '../../../context/NotificationContext';
import { categoryIcon } from '../../../utils/categoryIcon';
import { formatDistance } from '../../../utils/format';
import { colors, radius, spacing } from '../../../theme';

const GRADIENT = [colors.headerTop, colors.headerBottom];

function TopBar({ navigation, radiusMetres }) {
  const { t } = useTranslation();
  const { unreadCount } = useNotifications();
  return (
    <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}>
      <SafeAreaView edges={['top']} style={styles.topBar}>
        <View style={styles.topRow}>
          <LocationBar onPress={() => navigation.navigate('AddressList', { mode: 'select' })} />
          <View style={styles.actions}>
            <IconButton icon="notifications-outline" variant="onDark" size={44} rounded="square" badge={unreadCount || undefined} onPress={() => navigation.navigate('Notifications')} accessibilityLabel={t('home.notifications')} />
            <CartButton onDark onPress={() => navigation.navigate('Cart')} testID="home-cart" />
          </View>
        </View>
        <View style={styles.radiusPill} accessible accessibilityLabel={t('location.radiusNotice', { radius: formatDistance(radiusMetres) })}>
          <Ionicons name="navigate-circle" size={14} color={colors.accent} />
          <AppText variant="caption" color={colors.onPrimaryMuted}>
            {t('home.radiusShort', { radius: formatDistance(radiusMetres) })}
          </AppText>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

/** Pinned while the page scrolls (ScrollView stickyHeaderIndices). */
function StickySearch({ navigation, hints }) {
  const { t } = useTranslation();
  return (
    <View style={styles.searchWrap}>
      <SearchBar onPress={() => navigation.navigate('Search')} placeholder={t('home.searchPlaceholder')} hints={hints} testID="home-search" />
    </View>
  );
}

function LoadingBody() {
  return (
    <View style={styles.body}>
      <Skeleton height={120} borderRadius={radius.lg} style={styles.skBanner} />
      <Skeleton width="45%" height={20} style={styles.skTitle} />
      <SkeletonTileGrid count={8} />
      <SkeletonStoreRow />
      <SkeletonStoreRow />
    </View>
  );
}

export default function HomeScreen({ navigation }) {
  const { t } = useTranslation();
  const home = useHome();
  const popular = usePopularSearches();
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
        stickyHeaderIndices={[1]}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={home.refetch} tintColor={colors.primary} />}
      >
        <TopBar navigation={navigation} radiusMetres={data?.radiusMetres ?? 500} />
        <StickySearch navigation={navigation} hints={popular.data} />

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
            {data.banners?.length ? (
              <View style={styles.banners}>
                <BannerCarousel banners={data.banners} onPress={(b) => b.target?.type === 'category' && openCategory({ id: b.target.id })} />
              </View>
            ) : null}

            <SectionHeader title={t('home.shopByCategory')} actionLabel={t('common.seeAll')} onAction={() => navigation.navigate('Categories')} />
            <View style={styles.grid}>
              {(data.categories || []).slice(0, 8).map((c) => (
                <CategoryTile key={c.id} id={c.id} name={c.name} imageUrl={c.imageUrl} isNew={c.isNew} fallbackIcon={categoryIcon(c.slug)} onPress={() => openCategory(c)} />
              ))}
            </View>

            {data.popularProducts?.length ? (
              <>
                <SectionHeader title={t('home.popularProducts')} />
                <FlatList
                  horizontal
                  data={data.popularProducts}
                  keyExtractor={(p) => p.id}
                  showsHorizontalScrollIndicator={false}
                  style={styles.rail}
                  contentContainerStyle={styles.products}
                  renderItem={({ item }) => (
                    <ProductCard
                      compact
                      id={item.productId}
                      name={item.name}
                      unitLabel={item.unitLabel}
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
                  )}
                />
              </>
            ) : null}

            <SectionHeader title={t('home.nearbyStores')} actionLabel={t('common.seeAll')} onAction={() => navigation.navigate('StoresTab')} />
            <Card padded={false} style={styles.storeCard}>
              {data.nearbyStores.slice(0, 5).map((s, i) => (
                <View key={s.id} style={i > 0 && styles.divider}>
                  <StoreCard {...s} onPress={() => openStore(s.id)} />
                </View>
              ))}
            </Card>
          </View>
        )}
      </ScrollView>
      <ConfirmDialog {...cart.switchDialog} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingBottom: 110 }, // room for the floating cart bar + tab bar
  topBar: { paddingHorizontal: spacing.screen, paddingBottom: spacing.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.sm, gap: spacing.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  radiusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.xs, marginLeft: 26 },
  searchWrap: { backgroundColor: colors.headerBottom, paddingHorizontal: spacing.screen, paddingTop: spacing.xs, paddingBottom: spacing.md },
  body: { paddingHorizontal: spacing.screen, paddingTop: spacing.md, width: '100%', maxWidth: 900, alignSelf: 'center' },
  center: { alignItems: 'center', marginTop: spacing.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs },
  banners: { marginTop: spacing.xs },
  rail: { marginHorizontal: -spacing.screen },
  products: { gap: spacing.sm, paddingHorizontal: spacing.screen, paddingBottom: spacing.xs },
  storeCard: { paddingHorizontal: spacing.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  skTitle: { marginTop: spacing.lg, marginBottom: spacing.md },
  skBanner: { marginTop: spacing.sm },
});

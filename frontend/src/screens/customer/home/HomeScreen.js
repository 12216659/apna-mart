// Customer Home (identity v3, modelled on the quick-commerce reference video): green header with the
// shopping location and store count, a pinned search bar + category tab strip, a hero with the
// auto-scrolling top deals of the last 5 days beside four category tiles, offer chips, a warm "best deals" rail, the category grid,
// featured promo cards, stores in spotlight and a brand sign-off. Everything comes from GET /home for
// the selected point – no ETAs, ratings, sale names or stock are invented.
import { useMemo } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import {
  AppText,
  BannerCarousel,
  CartButton,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Illustration,
  PressableScale,
  SearchBar,
  SectionHeader,
  Skeleton,
  SkeletonTileGrid,
} from '../../../components/common';
import CategoryTile from '../../../components/product/CategoryTile';
import ProductCard from '../../../components/product/ProductCard';
import CategoryTabs from '../../../components/home/CategoryTabs';
import DealHero from '../../../components/home/DealHero';
import OfferStrip from '../../../components/home/OfferStrip';
import StoreSpotlightTile from '../../../components/home/StoreSpotlightTile';
import BrandFooter from '../../../components/home/BrandFooter';
import { useHome, usePopularSearches } from '../../../hooks/useCatalog';
import useCartActions from '../../../hooks/useCartActions';
import { useLocation } from '../../../context/LocationContext';
import { useNotifications } from '../../../context/NotificationContext';
import { categoryIcon } from '../../../utils/categoryIcon';
import { discountPercent, formatDistance } from '../../../utils/format';
import { colors, radius, spacing } from '../../../theme';

const MAX_W = 900;

function TopBar({ navigation, storeCount, radiusMetres }) {
  const { t } = useTranslation();
  const { selected } = useLocation();
  const { unreadCount } = useNotifications();
  const place = selected?.label || t('location.unnamedPlace');
  const openLocation = () => navigation.navigate('AddressList', { mode: 'select' });
  return (
    <SafeAreaView edges={['top']} style={styles.topBar}>
      <View style={styles.topRow}>
        <PressableScale
          onPress={openLocation}
          scaleTo={0.98}
          accessibilityRole="button"
          accessibilityLabel={`${t('location.shoppingNear')} ${place}. ${t('location.change')}`}
          containerStyle={styles.flex}
          testID="home-location"
        >
          <AppText variant="micro" weight="extrabold" color={colors.onPrimaryMuted} style={styles.brand}>
            {t('home.brand')}
          </AppText>
          <AppText variant="h1" color={colors.textOnPrimary} numberOfLines={1}>
            {place}
          </AppText>
          <View style={styles.subRow}>
            <Ionicons name="location" size={13} color={colors.accent} />
            <AppText variant="caption" weight="semibold" color={colors.onPrimaryMuted} numberOfLines={1} style={styles.flexShrink}>
              {storeCount != null
                ? t('home.storesNearby', {
                    count: storeCount,
                    radius: formatDistance(radiusMetres),
                  })
                : t('home.radiusShort', {
                    radius: formatDistance(radiusMetres),
                  })}
            </AppText>
            <Ionicons name="chevron-down" size={14} color={colors.textOnPrimary} />
          </View>
        </PressableScale>
        <View style={styles.actions}>
          <IconButton
            icon="notifications-outline"
            variant="onDark"
            size={42}
            badge={unreadCount || undefined}
            onPress={() => navigation.navigate('Notifications')}
            accessibilityLabel={t('home.notifications')}
          />
          <CartButton onDark onPress={() => navigation.navigate('Cart')} testID="home-cart" />
        </View>
      </View>
    </SafeAreaView>
  );
}

/** Pinned while the page scrolls (ScrollView stickyHeaderIndices): search + category tabs. */
function StickyBar({ navigation, hints, categories, onCategory }) {
  const { t } = useTranslation();
  return (
    <View style={styles.sticky}>
      <View style={styles.searchWrap}>
        <SearchBar elevated onPress={() => navigation.navigate('Search')} placeholder={t('home.searchPlaceholder')} hints={hints} testID="home-search" />
      </View>
      <CategoryTabs categories={categories} onSelect={onCategory} />
    </View>
  );
}

function LoadingBody() {
  return (
    <View style={styles.body}>
      <Skeleton height={140} borderRadius={radius.lg} style={styles.skBanner} />
      <Skeleton width="45%" height={20} style={styles.skTitle} />
      <SkeletonTileGrid count={8} />
    </View>
  );
}

export default function HomeScreen({ navigation }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const home = useHome();
  const popular = usePopularSearches();
  const cart = useCartActions();
  const data = home.data;
  const noStores = data && !data.nearbyStores?.length;
  const categories = data?.categories || [];
  const radiusMetres = data?.radiusMetres ?? 500;

  // Biggest backend discount first (display-only ordering of GET /home's popular products).
  const deals = useMemo(() => [...(data?.popularProducts || [])].sort((a, b) => discountPercent(b.price, b.mrp) - discountPercent(a.price, a.mrp)), [data?.popularProducts]);

  // About 2¾ cards visible, so the next one peeks (reference rails).
  const railCard = Math.round(Math.max(112, Math.min(150, (Math.min(width, MAX_W) - spacing.screen) / 2.75 - spacing.sm)));

  const openStore = (storeId) => navigation.navigate('StoreDetails', { storeId });
  const openProduct = (p) =>
    navigation.navigate('ProductDetails', {
      storeId: p.storeId,
      productId: p.productId,
    });
  const openCategory = (c) => navigation.navigate('StoresTab', { categoryId: c.id });
  const openBanner = (b) => (b.target?.type === 'category' ? openCategory({ id: b.target.id }) : navigation.navigate('StoresTab'));

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={home.refetch} tintColor={colors.textOnPrimary} colors={[colors.primary]} />}
      >
        <TopBar navigation={navigation} storeCount={data?.nearbyStores?.length} radiusMetres={radiusMetres} />
        <StickyBar navigation={navigation} hints={popular.data} categories={categories} onCategory={openCategory} />

        {home.isLoading ? (
          <>
            <View style={styles.heroTail} />
            <LoadingBody />
          </>
        ) : home.error ? (
          <>
            <View style={styles.heroTail} />
            <ErrorState error={home.error} onRetry={home.refetch} />
          </>
        ) : noStores ? (
          <>
            <View style={styles.heroTail} />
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
          </>
        ) : (
          <View>
            {/* Hero: continues the green header, rounded off at the bottom. */}
            <LinearGradient colors={[colors.headerTop, colors.headerBottom]} style={styles.hero}>
              <View style={styles.heroInner}>
                <AppText variant="display" color={colors.textOnPrimary} style={styles.tagline}>
                  {t('home.tagline')}
                </AppText>
                <DealHero topDeals={data.topDeals || []} categories={categories} onOpenProduct={openProduct} onOpenCategory={openCategory} />
              </View>
              <View style={styles.offers}>
                <OfferStrip banners={data.banners || []} onPress={openBanner} />
              </View>
            </LinearGradient>

            {deals.length ? (
              <View style={styles.dealBand}>
                <View style={styles.bandInner}>
                  <View style={styles.dealHead}>
                    <View style={styles.dealTitle}>
                      <Ionicons name="flame" size={20} color={colors.accent} />
                      <AppText variant="h2" accessibilityRole="header">
                        {t('home.bestDeals')}
                      </AppText>
                    </View>
                    <AppText variant="caption" color={colors.textMuted}>
                      {t('home.bestDealsSub')}
                    </AppText>
                  </View>
                </View>
                <FlatList
                  horizontal
                  data={deals}
                  keyExtractor={(p) => p.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.products}
                  renderItem={({ item }) => (
                    <ProductCard
                      compact
                      width={railCard}
                      id={item.productId}
                      name={item.name}
                      unitLabel={item.unitLabel}
                      imageUrl={item.imageUrl}
                      price={item.price}
                      mrp={item.mrp}
                      storeName={item.storeName}
                      outOfStock={item.stockStatus === 'out_of_stock'}
                      maxQuantity={Math.min(item.availableQuantity, item.maxPerOrder ?? Infinity)}
                      quantityInCart={cart.quantityOf(item)}
                      busy={cart.isBusy(item)}
                      onPress={() => openProduct(item)}
                      onAdd={() => cart.add(item)}
                      onIncrement={() => cart.increment(item)}
                      onDecrement={() => cart.decrement(item)}
                    />
                  )}
                />
                <View style={styles.bandInner}>
                  <PressableScale onPress={() => navigation.navigate('StoresTab')} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={t('home.browseAllStores')} style={styles.seeAll}>
                    <Ionicons name="storefront-outline" size={16} color={colors.primary} />
                    <AppText variant="label" color={colors.primary}>
                      {t('home.browseAllStores')}
                    </AppText>
                    <Ionicons name="chevron-forward" size={14} color={colors.primary} />
                  </PressableScale>
                </View>
              </View>
            ) : null}

            <View style={styles.body}>
              <SectionHeader title={t('home.shopByCategory')} actionLabel={t('common.seeAll')} onAction={() => navigation.navigate('Categories')} />
              <View style={styles.grid}>
                {categories.map((c) => (
                  <CategoryTile key={c.id} id={c.id} name={c.name} imageUrl={c.imageUrl} isNew={c.isNew} fallbackIcon={categoryIcon(c.slug)} onPress={() => openCategory(c)} />
                ))}
              </View>

              {data.banners?.length ? (
                <>
                  <SectionHeader title={t('home.featured')} />
                  <BannerCarousel banners={data.banners} onPress={openBanner} />
                </>
              ) : null}

              <SectionHeader title={t('home.spotlight')} subtitle={t('home.spotlightSub')} actionLabel={t('common.seeAll')} onAction={() => navigation.navigate('StoresTab')} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.products}>
              {data.nearbyStores.slice(0, 10).map((s) => (
                <StoreSpotlightTile key={s.id} {...s} onPress={() => openStore(s.id)} />
              ))}
            </ScrollView>

            <View style={styles.footerWrap}>
              <BrandFooter />
            </View>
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
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  topBar: {
    backgroundColor: colors.headerTop,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  brand: { letterSpacing: 1.6 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sticky: { backgroundColor: colors.headerTop },
  searchWrap: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  heroTail: {
    height: spacing.lg,
    backgroundColor: colors.headerTop,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  hero: {
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingBottom: spacing.lg,
  },
  heroInner: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.md,
    width: '100%',
    maxWidth: MAX_W,
    alignSelf: 'center',
  },
  tagline: { marginBottom: spacing.md, fontSize: 24, lineHeight: 30 },
  offers: { marginTop: spacing.md },
  dealBand: {
    backgroundColor: colors.dealBand,
    marginTop: spacing.lg,
    paddingVertical: spacing.lg,
  },
  bandInner: {
    paddingHorizontal: spacing.screen,
    width: '100%',
    maxWidth: MAX_W,
    alignSelf: 'center',
  },
  dealHead: { marginBottom: spacing.md },
  dealTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
  },
  body: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.xs,
    width: '100%',
    maxWidth: MAX_W,
    alignSelf: 'center',
  },
  center: { alignItems: 'center', marginTop: spacing.xl },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -spacing.xs,
  },
  products: {
    gap: spacing.sm,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xs,
  },
  footerWrap: { width: '100%', maxWidth: MAX_W, alignSelf: 'center' },
  skTitle: { marginTop: spacing.lg, marginBottom: spacing.md },
  skBanner: { marginTop: spacing.lg },
});

// Product details (reference right phone "Details"): hero image card with discount label,
// thumbnail strip, name + price pill, stats panel (stock / pack size / brand / store),
// description, "More from this store", and a bottom action bar (Add to Cart / stepper).
// Price, stock and limits are store-specific and come from the backend (500 m rule applies).
// params: { storeId, productId }
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import {
  AppText,
  Button,
  CartButton,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FavouriteButton,
  IconButton,
  ImageWithFallback,
  InlineAlert,
  SectionHeader,
  Skeleton,
} from '../../../components/common';
import PricePill from '../../../components/product/PricePill';
import QuantityStepper from '../../../components/product/QuantityStepper';
import StockBadge from '../../../components/product/StockBadge';
import OpenStatusBadge from '../../../components/store/OpenStatusBadge';
import useCartActions from '../../../hooks/useCartActions';
import useFavourites from '../../../hooks/useFavourites';
import { flattenPages, useStore, useStoreProduct, useStoreProducts } from '../../../hooks/useCatalog';
import { formatCurrency, formatDistance } from '../../../utils/format';
import { colors, pastelFor, radius, shadows, spacing } from '../../../theme';

/** Display-only discount derived from the backend's price and MRP. */
export function discountPercent(price, mrp) {
  const p = Number(price);
  const m = Number(mrp);
  if (!Number.isFinite(p) || !Number.isFinite(m) || m <= 0 || p >= m) return 0;
  return Math.floor(((m - p) / m) * 100);
}

function Stat({ label, value, onPress }) {
  const body = (
    <View style={styles.stat}>
      <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
        {label}
      </AppText>
      <AppText variant="label" numberOfLines={2} color={onPress ? colors.primaryDark : colors.textPrimary} style={styles.statValue}>
        {value}
      </AppText>
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={`${label}: ${value}`} style={styles.statWrap}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.statWrap} accessible accessibilityLabel={`${label}: ${value}`}>
      {body}
    </View>
  );
}

function MoreTile({ item, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.name}, ${formatCurrency(item.price)}`} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <View style={[styles.tileImg, { backgroundColor: pastelFor(item.productId) }]}>
        <ImageWithFallback uri={item.imageUrl} style={styles.tileImgInner} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
      </View>
      <AppText variant="label" numberOfLines={2} style={styles.tileName}>
        {item.name}
      </AppText>
      <AppText variant="caption" color={colors.textSecondary}>
        {formatCurrency(item.price)}
      </AppText>
    </Pressable>
  );
}

function Loading() {
  return (
    <View style={styles.pad}>
      <Skeleton height={260} borderRadius={radius.xl} />
      <Skeleton width="70%" height={22} style={styles.gapLg} />
      <Skeleton width="40%" height={16} style={styles.gapSm} />
      <Skeleton height={72} borderRadius={radius.lg} style={styles.gapLg} />
      <Skeleton height={60} style={styles.gapLg} />
    </View>
  );
}

export default function ProductDetailsScreen({ navigation, route }) {
  const { storeId, productId } = route.params || {};
  const { t } = useTranslation();
  const product = useStoreProduct(storeId, productId);
  const store = useStore(storeId);
  const p = product.data;
  const more = useStoreProducts(p ? storeId : null, { categoryId: p?.categoryId }); // waits for the product
  const moreList = flattenPages(more.data).filter((x) => x.productId !== productId).slice(0, 10);
  const cart = useCartActions();
  const favourites = useFavourites();
  const [imageIndex, setImageIndex] = useState(0);

  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('CustomerTabs'));
  const s = store.data;
  const closed = s ? !s.isOpen : false;

  const top = (
    <View style={styles.top}>
      <IconButton icon="chevron-back" onPress={back} accessibilityLabel={t('common.back')} />
      <AppText variant="display" accessibilityRole="header" style={styles.title}>
        {t('product.details')}
      </AppText>
      {p && favourites.enabled ? (
        <FavouriteButton active={favourites.isFavourite('products', p.id)} onToggle={() => favourites.toggle('products', p)} name={p.name} testID="product-favourite" />
      ) : null}
      <CartButton onPress={() => navigation.navigate('Cart')} />
    </View>
  );

  if (!storeId || !productId || product.error || (!product.isLoading && !p)) {
    const code = product.error?.code;
    const known = !product.error || ['STORE_OUT_OF_RANGE', 'STORE_NOT_FOUND', 'NOT_FOUND'].includes(code);
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.pad}>{top}</View>
        {known ? (
          <EmptyState
            icon={code === 'STORE_OUT_OF_RANGE' ? 'location-outline' : 'basket-outline'}
            title={code === 'STORE_OUT_OF_RANGE' ? t('store.outOfRange') : t('product.notFound')}
            body=""
            actionLabel={code === 'STORE_OUT_OF_RANGE' ? t('home.changeLocation') : t('product.browseStores')}
            onAction={() => (code === 'STORE_OUT_OF_RANGE' ? navigation.navigate('AddressList', { mode: 'select' }) : navigation.navigate('CustomerTabs', { screen: 'StoresTab' }))}
          />
        ) : (
          <ErrorState error={product.error} onRetry={product.refetch} />
        )}
      </SafeAreaView>
    );
  }

  if (product.isLoading) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.pad}>{top}</View>
        <Loading />
      </SafeAreaView>
    );
  }

  const images = p.images?.length ? p.images : p.imageUrl ? [p.imageUrl] : [];
  const hero = images[Math.min(imageIndex, Math.max(0, images.length - 1))] || null;
  const off = discountPercent(p.price, p.mrp);
  const out = p.stockStatus === 'out_of_stock';
  const max = Math.min(p.availableQuantity ?? Infinity, p.maxPerOrder ?? Infinity);
  const qty = cart.quantityOf(p);
  const busy = cart.isBusy(p);
  const storeName = s?.name || p.storeName;
  const openStore = () => navigation.navigate('StoreDetails', { storeId });
  const stockLabel = out ? t('product.outOfStock') : p.stockStatus === 'low_stock' && p.availableQuantity != null ? t('product.lowStock', { count: p.availableQuantity }) : t('product.inStock');

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.pad}>{top}</View>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <View style={[styles.heroCard, { backgroundColor: pastelFor(p.productId) }]}>
            <ImageWithFallback uri={hero} style={[styles.heroImg, out && styles.dim]} fallbackIcon="basket-outline" iconSize={80} iconColor={colors.primaryDark} accessibilityLabel={p.name} />
            {off > 0 ? (
              <AppText variant="h3" color={colors.primary} style={styles.off}>
                {t('product.percentOff', { percent: off })}
              </AppText>
            ) : null}
          </View>

          {images.length > 1 ? (
            <View style={styles.thumbs}>
              {images.slice(0, 6).map((uri, i) => (
                <Pressable
                  key={`${uri}-${i}`}
                  onPress={() => setImageIndex(i)}
                  accessibilityRole="button"
                  accessibilityLabel={t('product.imageN', { n: i + 1, total: images.length })}
                  accessibilityState={{ selected: i === imageIndex }}
                  style={[styles.thumb, { backgroundColor: pastelFor(`${p.productId}${i}`) }, i === imageIndex && styles.thumbActive]}
                >
                  <ImageWithFallback uri={uri} style={styles.thumbImg} fallbackIcon="image-outline" iconSize={16} />
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.titleRow}>
            <View style={styles.flex}>
              <AppText variant="h2" accessibilityRole="header">
                {p.name}
              </AppText>
              <AppText variant="bodySm" color={colors.textSecondary} style={styles.gapXs}>
                {[p.brand, p.unitLabel].filter(Boolean).join(' · ')}
              </AppText>
            </View>
            <PricePill price={p.price} mrp={p.mrp} />
          </View>

          <View style={styles.badges}>
            <StockBadge status={p.stockStatus} available={p.availableQuantity} />
            {p.maxPerOrder ? (
              <AppText variant="caption" color={colors.textSecondary}>
                {t('product.perOrderLimit', { count: p.maxPerOrder })}
              </AppText>
            ) : null}
          </View>

          {closed ? <InlineAlert tone="warning" message={t('store.closedBanner')} style={styles.gapLg} /> : null}

          <View style={styles.stats}>
            <Stat label={t('product.stock')} value={stockLabel} />
            <Stat label={t('product.unit')} value={p.unitLabel || '—'} />
            {p.brand ? <Stat label={t('product.brand')} value={p.brand} /> : null}
            <Stat label={t('product.store')} value={storeName} onPress={openStore} />
          </View>

          <Pressable onPress={openStore} accessibilityRole="button" accessibilityLabel={t('product.soldBy', { store: storeName })} style={({ pressed }) => [styles.storeRow, pressed && styles.pressed]}>
            <View style={styles.flex}>
              <AppText variant="caption" color={colors.textSecondary}>
                {t('product.soldByLabel')}
              </AppText>
              <AppText variant="bodyMedium" numberOfLines={1}>
                {storeName}
              </AppText>
              {s ? (
                <View style={styles.storeMeta}>
                  <OpenStatusBadge isOpen={s.isOpen} />
                  {s.distanceMetres != null ? (
                    <AppText variant="caption" color={colors.textSecondary}>
                      {` · ${formatDistance(s.distanceMetres)}`}
                    </AppText>
                  ) : null}
                </View>
              ) : null}
            </View>
            <AppText variant="label" color={colors.primary}>
              {t('store.viewStore')}
            </AppText>
          </Pressable>

          {p.description ? (
            <View style={styles.gapLg}>
              <AppText variant="label" color={colors.textSecondary}>
                {t('product.description')}
              </AppText>
              <AppText variant="body" color={colors.textSecondary} style={styles.desc}>
                {p.description}
              </AppText>
            </View>
          ) : null}
        </View>

        {moreList.length ? (
          <View style={styles.more}>
            <View style={styles.content}>
              <SectionHeader title={t('product.moreFromStore')} onAction={openStore} actionLabel={t('store.viewStore')} />
            </View>
            <FlatList
              horizontal
              data={moreList}
              keyExtractor={(x) => x.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.moreList}
              renderItem={({ item }) => <MoreTile item={item} onPress={() => navigation.push('ProductDetails', { storeId: item.storeId, productId: item.productId })} />}
            />
          </View>
        ) : null}
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.barWrap}>
        <View style={styles.bar}>
          {qty > 0 ? (
            <>
              <QuantityStepper value={qty} max={max} busy={busy} onIncrement={() => cart.increment(p)} onDecrement={() => cart.decrement(p)} />
              <Button
                title={t('cart.viewCart')}
                icon="cart-outline"
                fullWidth={false}
                onPress={() => navigation.navigate('Cart')}
                style={styles.flex}
                testID="details-view-cart"
              />
            </>
          ) : (
            <>
              <View style={styles.flex}>
                <AppText variant="caption" color={colors.textSecondary}>
                  {out ? t('product.outOfStock') : closed ? t('cart.storeClosed') : p.unitLabel}
                </AppText>
                <AppText variant="h3">{formatCurrency(p.price)}</AppText>
              </View>
              <Button
                title={t('product.addToCart')}
                icon="cart-outline"
                fullWidth={false}
                onPress={() => cart.add(p)}
                loading={busy}
                disabled={out || closed}
                style={styles.barButton}
                testID="details-add"
              />
            </>
          )}
        </View>
      </SafeAreaView>
      <ConfirmDialog {...cart.switchDialog} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  pad: { paddingHorizontal: spacing.screen },
  content: { paddingHorizontal: spacing.screen, width: '100%', maxWidth: 720, alignSelf: 'center' },
  scroll: { paddingBottom: 120 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  title: { flex: 1, marginLeft: spacing.xs },
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  dim: { opacity: 0.45 },
  gapXs: { marginTop: 2 },
  gapSm: { marginTop: spacing.sm },
  gapLg: { marginTop: spacing.lg },
  heroCard: { height: 280, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  heroImg: { width: '72%', height: '82%' },
  off: { position: 'absolute', top: spacing.lg, right: spacing.lg },
  thumbs: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  thumb: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  thumbActive: { borderColor: colors.primary },
  thumbImg: { width: '80%', height: '80%' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg },
  badges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md },
  stats: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.lg, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, marginTop: spacing.lg },
  statWrap: { flex: 1 },
  stat: { paddingHorizontal: spacing.xs, alignItems: 'center' },
  statValue: { marginTop: 2, textAlign: 'center' },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  storeMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  desc: { marginTop: spacing.xs, lineHeight: 22 },
  more: { marginTop: spacing.xl },
  moreList: { paddingHorizontal: spacing.screen, gap: spacing.md },
  tile: { width: 120 },
  tileImg: { width: 120, height: 110, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  tileImgInner: { width: '75%', height: '75%' },
  tileName: { marginTop: spacing.sm, minHeight: 34 },
  barWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.screen, backgroundColor: colors.background },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    ...shadows.soft,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  barButton: { flexShrink: 0 },
});

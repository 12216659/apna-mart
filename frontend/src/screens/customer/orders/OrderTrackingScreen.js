// Live order tracking (F9). Map with store / home / delivery-partner markers (partner position from
// the backend, refreshed every ~10 s), status + partner panel, delivery code, timeline, and
// banners for: this phone offline, partner offline, partner location not updated recently.
// Pickup orders show the store and the pickup lifecycle. Delivered → success screen.
// params: { orderId }
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Card, EmptyState, ErrorState, IconButton, InlineAlert, Skeleton } from '../../../components/common';
import AppMap from '../../../components/map/AppMap';
import DeliveryCodeCard from '../../../components/order/DeliveryCodeCard';
import OrderTimeline from '../../../components/order/OrderTimeline';
import { buildSteps, useTracking } from '../../../hooks/useOrders';
import useNetworkStatus from '../../../hooks/useNetworkStatus';
import { useLanguage } from '../../../context/LanguageContext';
import { formatTime } from '../../../utils/format';
import { colors, radius, shadows, spacing } from '../../../theme';

/** Markers for the map from a Tracking response. */
export function trackingMarkers(tr, t = (k) => k) {
  if (!tr) return [];
  const list = [
    {
      id: 'store',
      kind: 'store',
      latitude: tr.store.latitude,
      longitude: tr.store.longitude,
      label: tr.store.name,
    },
  ];
  if (tr.destination)
    list.push({
      id: 'home',
      kind: 'home',
      latitude: tr.destination.latitude,
      longitude: tr.destination.longitude,
      label: t('track.map.home'),
    });
  if (tr.partner?.location)
    list.push({
      id: 'rider',
      kind: 'rider',
      latitude: tr.partner.location.latitude,
      longitude: tr.partner.location.longitude,
      label: tr.partner.name,
    });
  return list;
}

/** Which warning banners apply (order of importance). */
export function trackingBanners(tr, { offline } = {}) {
  const out = [];
  if (offline) out.push('offline');
  if (tr?.partner && ['assigned', 'picked_up', 'out_for_delivery'].includes(tr.status)) {
    if (!tr.partner.online) out.push('partnerOffline');
    else if (!tr.partner.location) out.push('noLocation');
    else if (tr.partner.locationStale) out.push('stale');
  }
  return out;
}

export default function OrderTrackingScreen({ navigation, route }) {
  const { orderId } = route.params || {};
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { isOffline } = useNetworkStatus();
  const q = useTracking(orderId);
  const tr = q.data;

  useEffect(() => {
    if (tr?.status === 'delivered') navigation.replace('DeliverySuccess', { orderId });
  }, [tr?.status, navigation, orderId]);

  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('CustomerTabs', { screen: 'OrdersTab' }));

  if (q.isLoading || q.error || !tr) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.topBar}>
          <IconButton icon="chevron-back" onPress={back} accessibilityLabel={t('common.back')} />
        </View>
        {q.isLoading ? (
          <View style={styles.pad}>
            <Skeleton height={260} borderRadius={radius.lg} />
            <Skeleton height={140} borderRadius={radius.lg} style={styles.gapLg} />
          </View>
        ) : q.error?.code === 'NOT_FOUND' ? (
          <EmptyState icon="receipt-outline" title={t('orders.notFound')} body="" />
        ) : (
          <ErrorState error={q.error} onRetry={q.refetch} />
        )}
      </SafeAreaView>
    );
  }

  const isPickup = tr.fulfilment === 'pickup';
  const banners = trackingBanners(tr, { offline: isOffline });
  const markers = trackingMarkers(tr, t);
  const p = tr.partner;

  return (
    <View style={styles.root}>
      <View style={styles.map}>
        <AppMap initialCenter={tr.destination || tr.store} initialZoom={15} markers={markers} fitMarkers />
        <SafeAreaView edges={['top']} style={styles.topBar} pointerEvents="box-none">
          <IconButton icon="chevron-back" onPress={back} accessibilityLabel={t('common.back')} />
          <View
            style={[styles.livePill, shadows.soft]}
            accessible
            accessibilityLabel={t('track.updatedAt', {
              time: formatTime(tr.updatedAt, lang),
            })}
          >
            <View style={[styles.liveDot, q.isFetching && styles.liveDotOn]} />
            <AppText variant="caption" weight="bold">
              {t('track.updatedAt', { time: formatTime(tr.updatedAt, lang) })}
            </AppText>
          </View>
        </SafeAreaView>
      </View>

      <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent}>
        <View style={styles.handle} />
        <View style={[styles.status, shadows.soft]}>
          <AppText variant="h1" color={colors.textOnPrimary} accessibilityRole="header" accessibilityLiveRegion="polite">
            {t(`track.title.${isPickup && tr.status === 'ready_for_pickup' ? (tr.pickupVerified ? 'pickup_verified' : 'ready_for_pickup') : tr.status}`, {
              defaultValue: t(`order.status.${tr.status}`, {
                defaultValue: tr.status,
              }),
            })}
          </AppText>
          <AppText variant="bodySm" weight="semibold" color={colors.onPrimaryMuted} style={styles.gapXs}>
            {`#${tr.orderNumber} · ${tr.store.name}`}
          </AppText>
        </View>

        {/* The order's OTP (delivery or store pickup) sits right under the status: it is what the customer needs next. */}
        <View style={styles.gapMd}>
          <DeliveryCodeCard orderId={tr.orderId} status={tr.status} fulfilment={tr.fulfilment} />
        </View>
        {banners.map((b) => (
          <InlineAlert key={b} tone={b === 'offline' ? 'danger' : 'warning'} message={t(`track.banner.${b}`, { name: p?.name ?? '' })} style={styles.gapMd} />
        ))}

        {p ? (
          <Card style={styles.gapMd}>
            <View style={styles.row}>
              <View style={styles.avatar}>
                <Ionicons name="bicycle" size={22} color={colors.primary} />
              </View>
              <View style={styles.flex}>
                <AppText variant="h3">{p.name}</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {[p.vehicleType ? t(`rider.vehicles.${p.vehicleType}`) : null, t('track.partnerRole')].filter(Boolean).join(' · ')}
                </AppText>
              </View>
            </View>
            <AppText variant="caption" color={colors.textMuted} style={styles.gapSm}>
              {t('track.noEta')}
            </AppText>
          </Card>
        ) : !isPickup ? (
          tr.status === 'ready' ? <InlineAlert tone="info" message={t('track.waitingPartner')} style={styles.gapMd} /> : null
        ) : (
          <InlineAlert tone="info" message={tr.status === 'ready_for_pickup' ? t('track.pickupReady', { store: tr.store.name }) : t('track.pickupNotYet')} style={styles.gapMd} />
        )}


        <Card style={styles.gapMd}>
          <OrderTimeline steps={buildSteps(tr)} cancelled={['cancelled', 'rejected'].includes(tr.status)} />
        </Card>

        <AppText variant="label" color={colors.primary} onPress={() => navigation.navigate('OrderDetails', { orderId })} accessibilityRole="link" style={styles.details}>
          {t('track.viewDetails')}
        </AppText>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  pad: { paddingHorizontal: spacing.screen },
  map: { height: '42%', minHeight: 240, backgroundColor: colors.surfaceMuted },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  liveDotOn: { backgroundColor: colors.accent },
  panel: {
    flex: 1,
    marginTop: -18,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  panelContent: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xxxl,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginVertical: spacing.sm,
  },
  status: {
    backgroundColor: colors.headerTop,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    marginTop: spacing.lg,
    alignSelf: 'center',
    paddingVertical: spacing.sm,
  },
  gapXs: { marginTop: spacing.xs },
  gapSm: { marginTop: spacing.sm },
  gapMd: { marginTop: spacing.md },
  gapLg: { marginTop: spacing.lg },
});

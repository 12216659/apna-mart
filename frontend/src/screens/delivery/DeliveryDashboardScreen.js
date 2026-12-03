// Delivery partner dashboard (F8): online/offline (with a location explanation before asking for
// permission), today's deliveries / earnings / cash, the active delivery, and nearby offers to
// accept or decline. Offers come from the backend (ready orders within 3 km of the partner).
import { useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, BottomSheet, Button, Card, EmptyState, ErrorState, Header, InlineAlert, Screen, SectionHeader, Skeleton, useToast } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { useDeliveryDashboard, useDeliveryMutations, useOffers } from '../../hooks/useDelivery';
import * as deliveryService from '../../services/deliveryService';
import * as locationService from '../../services/locationService';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDistance } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

function Stat({ label, value, testID }) {
  return (
    <Card style={styles.stat} testID={testID}>
      <AppText variant="h2">{value}</AppText>
      <AppText variant="caption" color={colors.textSecondary}>
        {label}
      </AppText>
    </Card>
  );
}

export function OfferCard({ offer, onAccept, onDecline, busy }) {
  const { t } = useTranslation();
  return (
    <Card elevated style={styles.offer} testID={`offer-${offer.orderId}`}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <AppText variant="h3" numberOfLines={1}>
            {offer.store.name}
          </AppText>
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
            {offer.store.distanceFromYouMetres != null ? t('rider.offer.away', { distance: formatDistance(offer.store.distanceFromYouMetres) }) : offer.store.address}
          </AppText>
        </View>
        <View style={styles.pay}>
          <AppText variant="h2" color={colors.primaryDark}>
            {formatCurrency(offer.earning)}
          </AppText>
          <AppText variant="micro" color={colors.textSecondary}>
            {t('rider.offer.youEarn')}
          </AppText>
        </View>
      </View>
      <View style={[styles.row, styles.gapSm]}>
        <Ionicons name="navigate-outline" size={16} color={colors.textSecondary} />
        <AppText variant="bodySm" style={styles.flex} numberOfLines={1}>
          {t('rider.offer.dropTo', { area: offer.dropArea || '—' })}
          {offer.tripDistanceMetres != null ? ` · ${formatDistance(offer.tripDistanceMetres)}` : ''}
        </AppText>
      </View>
      <View style={[styles.row, styles.gapXs]}>
        <Ionicons name="cash-outline" size={16} color={colors.textSecondary} />
        <AppText variant="bodySm" style={styles.flex}>
          {offer.cashToCollect > 0 ? t('rider.offer.collect', { amount: formatCurrency(offer.cashToCollect) }) : t('rider.offer.prepaid')}
          {` · ${t('common.items', { count: offer.itemCount })}`}
        </AppText>
      </View>
      <View style={[styles.row, styles.gapMd]}>
        <Button title={t('rider.offer.decline')} variant="secondary" size="sm" fullWidth={false} onPress={onDecline} disabled={busy} style={styles.flex} testID={`decline-${offer.orderId}`} />
        <Button title={t('rider.offer.accept')} size="sm" fullWidth={false} onPress={onAccept} loading={busy} style={styles.flex2} testID={`accept-${offer.orderId}`} />
      </View>
    </Card>
  );
}

export default function DeliveryDashboardScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const dash = useDeliveryDashboard();
  const d = dash.data;
  const offers = useOffers(d?.online && !d?.active);
  const { setOnline, accept, decline } = useDeliveryMutations();
  const [explain, setExplain] = useState(false);
  const [goingOnline, setGoingOnline] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [locError, setLocError] = useState('');

  const goOnline = async () => {
    setGoingOnline(true);
    setLocError('');
    try {
      let p = await locationService.getPermission();
      if (p !== locationService.PERMISSION.GRANTED && p !== locationService.PERMISSION.BLOCKED) p = await locationService.requestPermission();
      if (p !== locationService.PERMISSION.GRANTED) {
        setBlocked(p === locationService.PERMISSION.BLOCKED);
        setLocError(t('rider.online.needLocation'));
        return;
      }
      const fix = await locationService.getCurrentPosition();
      await setOnline.mutateAsync(true);
      await deliveryService.sendLocation(fix); // offers need a fresh position
      setExplain(false);
      toast.show(t('rider.online.nowOnline'), 'success');
      offers.refetch();
    } catch (e) {
      setLocError(e?.reason ? t('rider.online.noFix') : errorMessage(e, t));
    } finally {
      setGoingOnline(false);
    }
  };

  const goOffline = async () => {
    try {
      await setOnline.mutateAsync(false);
      toast.show(t('rider.online.nowOffline'), 'info');
    } catch (e) {
      toast.show(e?.code === 'HAS_ACTIVE_DELIVERY' ? t('rider.online.finishFirst') : errorMessage(e, t), 'error');
    }
  };

  const onAccept = async (offer) => {
    try {
      await accept.mutateAsync(offer.orderId);
      toast.show(t('rider.offer.accepted'), 'success');
      navigation.navigate('Assigned');
    } catch (e) {
      toast.show(e?.code === 'OFFER_TAKEN' ? t('rider.offer.taken') : e?.code === 'HAS_ACTIVE_DELIVERY' ? t('rider.online.finishFirst') : errorMessage(e, t), 'error');
    }
  };

  const onDecline = async (offer) => {
    try {
      await decline.mutateAsync(offer.orderId);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const list = offers.data?.items || [];

  return (
    <Screen scroll={false} edges={['top', 'left', 'right']}>
      <Header title={t('shop.dash.hello', { name: user?.fullName?.split(' ')[0] ?? '' })} large={false} />
      {dash.isLoading ? (
        <View>
          <Skeleton height={80} borderRadius={radius.lg} />
          <Skeleton height={90} borderRadius={radius.lg} style={styles.gapLg} />
        </View>
      ) : dash.error ? (
        <ErrorState error={dash.error} onRetry={dash.refetch} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={dash.isRefetching} onRefresh={() => (dash.refetch(), offers.refetch())} tintColor={colors.primary} />}
        >
          <Card elevated style={[styles.onlineCard, d.online ? styles.onCard : styles.offCard]}>
            <Ionicons name={d.online ? 'radio' : 'moon-outline'} size={26} color={d.online ? colors.primary : colors.textSecondary} />
            <View style={styles.flex}>
              <AppText variant="h3">{d.online ? t('rider.online.on') : t('rider.online.off')}</AppText>
              <AppText variant="caption" color={colors.textSecondary}>
                {d.online ? t('rider.online.onHint') : t('rider.online.offHint')}
              </AppText>
            </View>
            <Switch
              value={d.online}
              disabled={setOnline.isPending || goingOnline}
              onValueChange={(v) => (v ? setExplain(true) : goOffline())}
              trackColor={{ true: colors.primary, false: colors.border }}
              thumbColor={colors.surface}
              accessibilityLabel={t('rider.online.switch')}
              testID="rider-online-switch"
            />
          </Card>

          <SectionHeader title={t('shop.dash.today')} />
          <View style={styles.stats}>
            <Stat label={t('rider.stats.deliveries')} value={d.today.deliveries} testID="rider-stat-deliveries" />
            <Stat label={t('rider.stats.earnings')} value={formatCurrency(d.today.earnings)} />
            <Stat label={t('rider.stats.cash')} value={formatCurrency(d.today.cashCollected)} />
          </View>

          {d.active ? (
            <>
              <SectionHeader title={t('rider.active.title')} />
              <Card elevated onPress={() => navigation.navigate('Assigned')} testID="rider-active-card">
                <AppText variant="h3">{d.active.step === 'to_store' ? t('rider.steps.to_store') : t('rider.steps.to_customer')}</AppText>
                <AppText variant="bodySm" color={colors.textSecondary}>
                  {`#${d.active.orderNumber} · ${d.active.step === 'to_store' ? d.active.store.name : d.active.customer.name}`}
                </AppText>
                <Button title={t('rider.active.continue')} icon="arrow-forward" size="sm" fullWidth={false} onPress={() => navigation.navigate('Assigned')} style={styles.gapMd} />
              </Card>
            </>
          ) : d.online ? (
            <>
              <SectionHeader title={t('rider.offer.title')} />
              {offers.isLoading ? (
                <Skeleton height={150} borderRadius={radius.lg} />
              ) : offers.error ? (
                <ErrorState error={offers.error} onRetry={offers.refetch} />
              ) : list.length ? (
                list.map((o) => (
                  <OfferCard key={o.orderId} offer={o} busy={accept.isPending && accept.variables === o.orderId} onAccept={() => onAccept(o)} onDecline={() => onDecline(o)} />
                ))
              ) : (
                <EmptyState
                  icon="bicycle-outline"
                  title={offers.data?.reason === 'NO_LOCATION' ? t('rider.offer.noLocation') : t('rider.offer.none')}
                  body={t('rider.offer.noneBody')}
                />
              )}
            </>
          ) : (
            <EmptyState icon="moon-outline" title={t('rider.online.offTitle')} body={t('rider.online.offBody')} actionLabel={t('rider.online.goOnline')} onAction={() => setExplain(true)} />
          )}
        </ScrollView>
      )}

      <BottomSheet
        visible={explain}
        onClose={() => setExplain(false)}
        title={t('rider.online.explainTitle')}
        footer={
          blocked ? (
            <Button title={t('location.openSettings')} onPress={() => Linking.openSettings()} />
          ) : (
            <Button title={t('rider.online.allow')} icon="location-outline" onPress={goOnline} loading={goingOnline} testID="rider-allow-location" />
          )
        }
      >
        {['why1', 'why2', 'why3'].map((k) => (
          <View key={k} style={[styles.row, styles.gapSm]}>
            <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
            <AppText variant="body" style={styles.flex}>
              {t(`rider.online.${k}`)}
            </AppText>
          </View>
        ))}
        {locError ? <InlineAlert tone="warning" message={locError} style={styles.gapMd} /> : null}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxxl },
  flex: { flex: 1 },
  flex2: { flex: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  gapXs: { marginTop: spacing.xs },
  gapSm: { marginTop: spacing.sm },
  gapMd: { marginTop: spacing.md },
  gapLg: { marginTop: spacing.lg },
  onlineCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderLeftWidth: 4 },
  onCard: { borderLeftColor: colors.primary },
  offCard: { borderLeftColor: colors.border },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1 },
  offer: { marginBottom: spacing.md },
  pay: { alignItems: 'flex-end' },
});

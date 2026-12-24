// Shop dashboard (F7): one store card (open / closed / temporarily unavailable, hours, link to Store
// settings), all-time overview, today's orders / revenue, new orders to act on, low-stock items.
// Everything comes from GET /shopkeeper/dashboard (refreshes every 30 s) – no figures are computed here.
// Boxes have soft tinted, textured backgrounds (components/shop/BoxTexture) in the app's own colours:
// green, with orange only for new orders and low stock; the store card follows its open / closed status.
// New orders: a bell in the header (unread notifications count → Notifications) and an orange strip
// while orders wait to be accepted (→ Orders, New tab). Both refresh with their 30 s polling.
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Card, Chip, ConfirmDialog, EmptyState, ErrorState, Header, IconButton, Screen, SectionHeader, Skeleton, useToast } from '../../components/common';
import OrderCard from '../../components/order/OrderCard';
import BoxTexture from '../../components/shop/BoxTexture';
import StockAdjustSheet from '../../components/shop/StockAdjustSheet';
import { useShopDashboard, useShopMutations } from '../../hooks/useShop';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

/** Store card tint and texture colour by availability. */
const STATUS_LOOK = {
  open: { tint: colors.primaryTint, tone: colors.primary },
  temporarily_unavailable: { tint: colors.accentTint, tone: colors.accent },
  closed: { tint: colors.dangerTint, tone: colors.danger },
};

function Stat({ icon, label, value, tone = colors.primary, tint = colors.primaryTint, onPress, testID }) {
  const body = (
    <Card tint={tint} style={styles.stat} testID={testID}>
      <BoxTexture tone={tone} icon={icon} />
      <View style={styles.statIcon}>
        <Ionicons name={icon} size={18} color={tone} />
      </View>
      <AppText variant="h2" style={styles.statValue}>
        {value}
      </AppText>
      <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
        {label}
      </AppText>
    </Card>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} style={styles.statWrap}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.statWrap} accessible accessibilityLabel={`${label}: ${value}`}>
      {body}
    </View>
  );
}

export const AVAILABILITY = ['open', 'closed', 'temporarily_unavailable'];
/** Low-stock rows shown on the dashboard; "Show all" opens the full list on Products. */
const LOW_STOCK_PREVIEW = 3;

const availabilityOf = (store) => store?.availability ?? (store?.isOpen ? 'open' : 'closed');

export default function ShopDashboardScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const dash = useShopDashboard();
  const { updateStore } = useShopMutations();
  const [confirmStatus, setConfirmStatus] = useState(null); // 'closed' | 'temporarily_unavailable' awaiting confirmation
  const [stockFor, setStockFor] = useState(null); // product whose stock is being adjusted
  const d = dash.data;
  const availability = availabilityOf(d?.store);

  const setAvailability = async (next) => {
    setConfirmStatus(null);
    try {
      await updateStore.mutateAsync({ availability: next });
      toast.show(t(`shop.dash.now.${next}`), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };
  const pickAvailability = (next) => {
    if (next === availability || updateStore.isPending) return;
    if (next === 'open') setAvailability('open');
    else setConfirmStatus(next);
  };

  const openOrders = (tab) => navigation.navigate('ShopOrders', { tab });
  const openLowStock = () => navigation.navigate('ShopProducts', { filter: 'lowOrOut' });

  return (
    <Screen scroll={false} edges={['top', 'left', 'right']}>
      <Header title={t('shop.dash.hello', { name: user?.fullName?.split(' ')[0] ?? '' })} subtitle={d?.store?.name}
        large={false}
        right={
          <IconButton
            icon="notifications-outline"
            variant="onDark"
            size={42}
            badge={unreadCount || undefined}
            onPress={() => navigation.navigate('Notifications')}
            accessibilityLabel={unreadCount ? t('shop.dash.notificationsUnread', { count: unreadCount }) : t('shop.dash.notifications')}
            testID="shop-notifications"
          />
        }
      />
      {dash.error && !d ? (
        <ErrorState error={dash.error} onRetry={dash.refetch} />
      ) : !d ? (
        <View>
          <Skeleton height={72} borderRadius={radius.lg} />
          <Skeleton height={110} borderRadius={radius.lg} style={styles.gap} />
          <Skeleton height={160} borderRadius={radius.lg} style={styles.gap} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={dash.isRefetching} onRefresh={dash.refetch} tintColor={colors.primary} />}
        >
          {d.newOrders > 0 ? (
            <Pressable
              onPress={() => openOrders('new')}
              accessibilityRole="button"
              accessibilityLabel={t('shop.dash.newWaiting', { count: d.newOrders })}
              style={({ pressed }) => [styles.alert, pressed && styles.alertPressed]}
              testID="shop-new-orders-alert"
            >
              <View style={styles.alertIcon}>
                <Ionicons name="notifications" size={18} color={colors.accent} />
              </View>
              <AppText variant="bodyMedium" color={colors.accentText} style={styles.flex}>
                {t('shop.dash.newWaiting', { count: d.newOrders })}
              </AppText>
              <AppText variant="label" color={colors.accentText}>
                {t('shop.dash.view')}
              </AppText>
              <Ionicons name="chevron-forward" size={16} color={colors.accentText} />
            </Pressable>
          ) : null}
          <Card tint={(STATUS_LOOK[availability] || STATUS_LOOK.open).tint} style={[styles.openCard, styles.textured, availability === 'closed' && styles.closedCard, availability === 'temporarily_unavailable' && styles.pausedCard]} testID="shop-status-card">
            <BoxTexture tone={(STATUS_LOOK[availability] || STATUS_LOOK.open).tone} icon="storefront-outline" />
            <View style={styles.storeHead}>
              <View style={styles.flex}>
                <AppText variant="h3">{t(`shop.dash.status.${availability}`)}</AppText>
                {d.store?.hoursLabel ? (
                  <AppText variant="caption" color={colors.textSecondary}>
                    {d.store.hoursLabel}
                  </AppText>
                ) : null}
              </View>
              <Pressable
                onPress={() => navigation.navigate('StoreSettings')}
                accessibilityRole="button"
                accessibilityLabel={t('shop.settings.title')}
                hitSlop={8}
                style={({ pressed }) => [styles.settingsLink, pressed && styles.pressed]}
                testID="shop-settings"
              >
                <Ionicons name="settings-outline" size={16} color={colors.primary} />
                <AppText variant="label" color={colors.primary}>
                  {t('shop.dash.settings')}
                </AppText>
              </Pressable>
            </View>
            <AppText variant="caption" color={colors.textSecondary}>
              {t(`shop.dash.statusHint.${availability}`)}
            </AppText>
            <View style={styles.statusChips} accessibilityRole="radiogroup" accessibilityLabel={t('shop.dash.openSwitch')}>
              {AVAILABILITY.map((a) => (
                <Chip key={a} label={t(`shop.dash.status.${a}`)} selected={availability === a} disabled={updateStore.isPending} onPress={() => pickAvailability(a)} testID={`shop-status-${a}`} />
              ))}
            </View>
          </Card>

          {d.totals ? (
            <>
              <SectionHeader title={t('shop.dash.overview')} />
              <View style={styles.stats}>
                <Stat icon="cube-outline" label={t('shop.dash.totalProducts')} value={d.totals.products} onPress={() => navigation.navigate('ShopProducts')} testID="stat-total-products" />
                <Stat icon="receipt-outline" label={t('shop.dash.totalOrders')} value={d.totals.orders} testID="stat-total-orders" />
                <Stat icon="wallet-outline" label={t('shop.dash.totalSales')} value={formatCurrency(d.totals.sales)} testID="stat-total-sales" />
              </View>
            </>
          ) : null}

          <SectionHeader title={t('shop.dash.today')} />
          <View style={styles.stats}>
            <Stat icon="receipt-outline" label={t('shop.dash.ordersToday')} value={d.today.orders} testID="stat-orders" />
            <Stat icon="cash-outline" label={t('shop.dash.revenueToday')} value={formatCurrency(d.today.revenue)} testID="stat-revenue" />
          </View>
          <View style={[styles.stats, styles.gapSm]}>
            <Stat icon="notifications-outline" tone={colors.accent} tint={colors.accentTint} label={t('shop.dash.newOrders')} value={d.newOrders} onPress={() => openOrders('new')} testID="stat-new" />
            <Stat icon="time-outline" label={t('shop.dash.activeOrders')} value={d.activeOrders} onPress={() => openOrders('active')} testID="stat-active" />
          </View>

          <SectionHeader title={t('shop.dash.newToAccept')} actionLabel={d.newOrders ? t('common.seeAll') : undefined} onAction={d.newOrders ? () => openOrders('new') : undefined} />
          {d.recentNew.length ? (
            d.recentNew.map((o) => (
              <OrderCard
                key={o.id}
                orderNumber={o.orderNumber}
                storeName={o.customerName}
                placedAt={o.placedAt}
                itemCount={o.itemCount}
                total={o.total}
                status={o.status}
                pickupVerified={o.pickupVerified}
                paymentStatusLabel={t(`shop.fulfilment.${o.fulfilment}`)}
                onPress={() => navigation.navigate('ShopOrderDetails', { orderId: o.id })}
              />
            ))
          ) : (
            <EmptyState icon="checkmark-circle-outline" title={t('shop.dash.noNew')} body={availability === 'open' ? t('shop.dash.noNewBody') : t(`shop.dash.statusHint.${availability}`)} style={styles.empty} />
          )}

          <SectionHeader title={t('shop.dash.lowStock')} actionLabel={d.lowStockCount ? t('common.seeAll') : undefined} onAction={d.lowStockCount ? openLowStock : undefined} />
          {d.lowStock.length ? (
            <Card tint={colors.accentTint} padded={false} style={styles.textured}>
              <BoxTexture tone={colors.accent} />
              {d.lowStock.slice(0, LOW_STOCK_PREVIEW).map((p, i) => (
                <Pressable
                  key={p.id}
                  onPress={() => setStockFor(p)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.lowRow, i > 0 && styles.divider, pressed && styles.pressed]}
                >
                  <View style={styles.flex}>
                    <AppText variant="bodyMedium" numberOfLines={1}>
                      {p.name}
                    </AppText>
                    <AppText variant="caption" color={colors.textSecondary}>
                      {p.unitLabel}
                    </AppText>
                  </View>
                  <AppText variant="label" color={p.availableQuantity === 0 ? colors.danger : colors.accent}>
                    {p.availableQuantity === 0 ? t('product.outOfStock') : t('shop.inv.left', { count: p.availableQuantity })}
                  </AppText>
                </Pressable>
              ))}
            </Card>
          ) : (
            <AppText variant="bodySm" color={colors.textSecondary}>
              {t('shop.dash.stockOk')}
            </AppText>
          )}
        </ScrollView>
      )}
      <ConfirmDialog
        visible={Boolean(confirmStatus)}
        title={confirmStatus === 'temporarily_unavailable' ? t('shop.dash.pauseTitle') : t('shop.dash.closeTitle')}
        message={t('shop.dash.closeBody')}
        confirmLabel={confirmStatus === 'temporarily_unavailable' ? t('shop.dash.pauseConfirm') : t('shop.dash.closeConfirm')}
        destructive
        onCancel={() => setConfirmStatus(null)}
        onConfirm={() => setAvailability(confirmStatus)}
      />
      {stockFor ? <StockAdjustSheet key={stockFor.id} product={stockFor} onClose={() => setStockFor(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxxl },
  flex: { flex: 1 },
  gap: { marginTop: spacing.lg },
  gapSm: { marginTop: spacing.sm },
  openCard: { gap: spacing.xs, borderLeftWidth: 4, borderLeftColor: colors.primary },
  closedCard: { borderLeftColor: colors.danger },
  pausedCard: { borderLeftColor: colors.accent },
  storeHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  settingsLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.surface },
  statusChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  stats: { flexDirection: 'row', gap: spacing.sm },
  statWrap: { flex: 1 },
  stat: { flex: 1, minHeight: 104, overflow: 'hidden' },
  statIcon: { width: 34, height: 34, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  textured: { overflow: 'hidden' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.accentTint, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginBottom: spacing.md },
  alertPressed: { opacity: 0.85 },
  alertIcon: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  statValue: { marginTop: spacing.xs },
  empty: { paddingVertical: spacing.lg },
  lowRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { backgroundColor: colors.surfaceMuted },
});

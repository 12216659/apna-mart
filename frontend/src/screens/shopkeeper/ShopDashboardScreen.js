// Shop dashboard (F7): open/closed switch, today's orders / revenue / completed, new orders to
// act on, low-stock items. Everything comes from GET /shopkeeper/dashboard (refreshes every 30 s).
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Card, ConfirmDialog, EmptyState, ErrorState, Header, Screen, SectionHeader, Skeleton, useToast } from '../../components/common';
import OrderCard from '../../components/order/OrderCard';
import { useShopDashboard, useShopMutations } from '../../hooks/useShop';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

function Stat({ icon, label, value, tone = colors.primary, onPress, testID }) {
  const body = (
    <Card style={styles.stat} testID={testID}>
      <Ionicons name={icon} size={20} color={tone} />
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

export default function ShopDashboardScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const dash = useShopDashboard();
  const { updateStore } = useShopMutations();
  const [confirmClose, setConfirmClose] = useState(false);
  const d = dash.data;

  const setOpen = async (isOpen) => {
    setConfirmClose(false);
    try {
      await updateStore.mutateAsync({ isOpen });
      toast.show(isOpen ? t('shop.dash.nowOpen') : t('shop.dash.nowClosed'), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const openOrders = (tab) => navigation.navigate('ShopOrders', { tab });

  return (
    <Screen scroll={false} edges={['top', 'left', 'right']}>
      <Header title={t('shop.dash.hello', { name: user?.fullName?.split(' ')[0] ?? '' })} subtitle={d?.store?.name} large={false} />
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
          <Card elevated style={[styles.openCard, !d.store.isOpen && styles.closedCard]}>
            <View style={styles.flex}>
              <AppText variant="h3">{d.store.isOpen ? t('shop.dash.open') : t('shop.dash.closed')}</AppText>
              <AppText variant="caption" color={colors.textSecondary}>
                {d.store.isOpen ? t('shop.dash.openHint') : t('shop.dash.closedHint')}
              </AppText>
            </View>
            <Switch
              value={d.store.isOpen}
              disabled={updateStore.isPending}
              onValueChange={(v) => (v ? setOpen(true) : setConfirmClose(true))}
              trackColor={{ true: colors.primary, false: colors.border }}
              thumbColor={colors.surface}
              accessibilityLabel={t('shop.dash.openSwitch')}
              testID="shop-open-switch"
            />
          </Card>

          <SectionHeader title={t('shop.dash.today')} />
          <View style={styles.stats}>
            <Stat icon="receipt-outline" label={t('shop.dash.ordersToday')} value={d.today.orders} testID="stat-orders" />
            <Stat icon="cash-outline" label={t('shop.dash.revenueToday')} value={formatCurrency(d.today.revenue)} testID="stat-revenue" />
            <Stat icon="checkmark-done-outline" label={t('shop.dash.completedToday')} value={d.today.completed} />
          </View>
          <View style={[styles.stats, styles.gapSm]}>
            <Stat icon="notifications-outline" tone={colors.accent} label={t('shop.dash.newOrders')} value={d.newOrders} onPress={() => openOrders('new')} testID="stat-new" />
            <Stat icon="time-outline" label={t('shop.dash.activeOrders')} value={d.activeOrders} onPress={() => openOrders('active')} />
            <Stat icon="alert-circle-outline" tone={colors.danger} label={t('shop.dash.lowStock')} value={d.lowStockCount} onPress={() => navigation.navigate('ShopInventory', { lowStock: true })} />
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
            <EmptyState icon="checkmark-circle-outline" title={t('shop.dash.noNew')} body={d.store.isOpen ? t('shop.dash.noNewBody') : t('shop.dash.closedHint')} style={styles.empty} />
          )}

          <SectionHeader title={t('shop.dash.lowStock')} actionLabel={d.lowStockCount ? t('common.seeAll') : undefined} onAction={d.lowStockCount ? () => navigation.navigate('ShopInventory', { lowStock: true }) : undefined} />
          {d.lowStock.length ? (
            <Card padded={false}>
              {d.lowStock.map((p, i) => (
                <Pressable
                  key={p.id}
                  onPress={() => navigation.navigate('ShopInventory', { adjust: p.id })}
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
        visible={confirmClose}
        title={t('shop.dash.closeTitle')}
        message={t('shop.dash.closeBody')}
        confirmLabel={t('shop.dash.closeConfirm')}
        destructive
        onCancel={() => setConfirmClose(false)}
        onConfirm={() => setOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxxl },
  flex: { flex: 1 },
  gap: { marginTop: spacing.lg },
  gapSm: { marginTop: spacing.sm },
  openCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderLeftWidth: 4, borderLeftColor: colors.primary },
  closedCard: { borderLeftColor: colors.danger },
  stats: { flexDirection: 'row', gap: spacing.sm },
  statWrap: { flex: 1 },
  stat: { flex: 1, minHeight: 104 },
  statValue: { marginTop: spacing.xs },
  empty: { paddingVertical: spacing.lg },
  lowRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { backgroundColor: colors.surfaceMuted },
});

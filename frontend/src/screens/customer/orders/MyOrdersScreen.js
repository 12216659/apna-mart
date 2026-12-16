// My Orders: active orders (OTP, payment and live status one tap away) and previous ones, from
// GET /orders with pagination and pull-to-refresh. An order still waiting for its online payment opens
// the Payment screen.
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, CartButton, Header, Screen, SegmentedTabs, SkeletonStoreRow } from '../../../components/common';
import OrderCard from '../../../components/order/OrderCard';
import { slotLabel } from '../../../components/order/PickupSlots';
import { useLanguage } from '../../../context/LanguageContext';
import { flattenPages } from '../../../hooks/useCatalog';
import { PENDING_PAYMENT, isActive, useOrders } from '../../../hooks/useOrders';
import { colors, spacing } from '../../../theme';

const TABS = ['active', 'previous'];

export default function MyOrdersScreen({ navigation }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('active');
  const orders = useOrders(tab);
  const { lang } = useLanguage();
  const list = flattenPages(orders.data);

  const detail = (o) => {
    const how = t(o.fulfilment === 'pickup' ? 'store.pickup' : 'store.delivery');
    return o.fulfilment === 'pickup' && o.pickupSlot && isActive(o.status) ? `${how} · ${slotLabel(o.pickupSlot, t, lang)}` : how;
  };
  const action = (o) => {
    if (o.status === PENDING_PAYMENT) return { label: t('payment.complete'), go: () => navigation.navigate('Payment', { orderId: o.id }) };
    if (!isActive(o.status)) return null;
    return { label: t(o.fulfilment === 'pickup' ? 'track.viewPickup' : 'track.track'), go: () => navigation.navigate('OrderTracking', { orderId: o.id }) };
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('orders.myOrders')} right={<CartButton onPress={() => navigation.navigate('Cart')} />} />
      <SegmentedTabs value={tab} onChange={setTab} tabs={TABS.map((key) => ({ key, label: t(`orders.tabs.${key}`) }))} />
      <AsyncContent
        loading={orders.isLoading}
        error={orders.error}
        onRetry={orders.refetch}
        isEmpty={!list.length}
        loadingView={
          <View>
            <SkeletonStoreRow />
            <SkeletonStoreRow />
          </View>
        }
        empty={
          tab === 'active'
            ? {
                icon: 'receipt-outline',
                title: t('orders.empty.active'),
                body: t('orders.emptyBody'),
                actionLabel: t('product.browseStores'),
                onAction: () => navigation.navigate('StoresTab'),
              }
            : {
                icon: 'receipt-outline',
                title: t(`orders.empty.${tab}`),
                body: '',
              }
        }
      >
        <FlatList
          data={list}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.list}
          refreshing={orders.isRefetching && !orders.isFetchingNextPage}
          onRefresh={orders.refetch}
          onEndReachedThreshold={0.4}
          onEndReached={() => orders.hasNextPage && !orders.isFetchingNextPage && orders.fetchNextPage()}
          ListHeaderComponent={
            tab === 'active' ? (
              <AppText variant="caption" color={colors.textSecondary} style={styles.hint}>
                {t('orders.activeHint')}
              </AppText>
            ) : null
          }
          ListFooterComponent={orders.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <OrderCard
              testID={`my-order-${item.id}`}
              orderNumber={item.orderNumber}
              storeName={item.storeName}
              placedAt={item.placedAt}
              itemCount={item.itemCount}
              total={item.total}
              status={item.status}
              pickupVerified={item.pickupVerified}
              detail={detail(item)}
              paymentStatusLabel={item.paymentStatusLabel}
              onPress={item.status === PENDING_PAYMENT ? action(item).go : () => navigation.navigate('OrderDetails', { orderId: item.id })}
              onTrack={action(item)?.go}
              trackLabel={action(item)?.label}
            />
          )}
        />
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingTop: spacing.md, paddingBottom: spacing.xxxl },
  hint: { marginBottom: spacing.md },
  more: { marginVertical: spacing.lg },
});

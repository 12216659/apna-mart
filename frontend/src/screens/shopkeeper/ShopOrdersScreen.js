// Shop orders (F7): New / Active / Completed / Cancelled tabs from GET /shopkeeper/orders.
// "New" refreshes every 20 s until push/socket arrive in F11.
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AsyncContent, Header, Screen, SegmentedTabs, SkeletonStoreRow } from '../../components/common';
import OrderCard from '../../components/order/OrderCard';
import { slotLabel } from '../../components/order/PickupSlots';
import { useLanguage } from '../../context/LanguageContext';
import { flattenPages } from '../../hooks/useCatalog';
import { useShopOrders } from '../../hooks/useShop';
import { colors, spacing } from '../../theme';

export const SHOP_ORDER_TABS = ['new', 'active', 'completed', 'cancelled'];

/** Pickup orders still to be handed over: when the customer comes, or that they are here. */
function shopDetail(o, t, lang) {
  if (o.fulfilment !== 'pickup' || ['collected', 'cancelled', 'rejected'].includes(o.status)) return null;
  if (o.arrivedAt) return t('shop.order.arrivedShort');
  return o.pickupSlot ? t('pickup.at', { time: slotLabel(o.pickupSlot, t, lang) }) : null;
}

export default function ShopOrdersScreen({ navigation, route }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const [tab, setTab] = useState(SHOP_ORDER_TABS.includes(route.params?.tab) ? route.params.tab : 'new');
  // The dashboard can ask for a tab; follow it when the param changes (render-time adjustment).
  const [lastParam, setLastParam] = useState(route.params?.tab);
  if (route.params?.tab !== lastParam) {
    setLastParam(route.params?.tab);
    if (SHOP_ORDER_TABS.includes(route.params?.tab)) setTab(route.params.tab);
  }
  const orders = useShopOrders(tab);
  const list = flattenPages(orders.data);

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('shop.orders.title')} />
      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={SHOP_ORDER_TABS.map((key) => ({
          key,
          label: t(`shop.orders.tabs.${key}`),
        }))}
      />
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
        empty={{
          icon: 'receipt-outline',
          title: t(`shop.orders.empty.${tab}`),
          body: tab === 'new' ? t('shop.orders.emptyNewBody') : '',
        }}
      >
        <FlatList
          data={list}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.list}
          refreshing={orders.isRefetching && !orders.isFetchingNextPage}
          onRefresh={orders.refetch}
          onEndReachedThreshold={0.4}
          onEndReached={() => orders.hasNextPage && !orders.isFetchingNextPage && orders.fetchNextPage()}
          ListFooterComponent={orders.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <OrderCard
              testID={`shop-order-${item.id}`}
              orderNumber={item.orderNumber}
              storeName={item.customerName}
              placedAt={item.placedAt}
              itemCount={item.itemCount}
              total={item.total}
              status={item.status}
              pickupVerified={item.pickupVerified}
              audience="shop"
              detail={shopDetail(item, t, lang)}
              paymentStatusLabel={`${t(`shop.fulfilment.${item.fulfilment}`)} · ${item.paymentStatusLabel}`}
              onPress={() => navigation.navigate('ShopOrderDetails', { orderId: item.id })}
            />
          )}
        />
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingTop: spacing.md, paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
});

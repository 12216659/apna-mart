// My Orders (F6, basic): the customer's orders from GET /orders with status tabs, pagination and
// pull-to-refresh. Tapping opens Order details; active orders get a Track button (F9).
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AsyncContent, CartButton, Header, Screen, SegmentedTabs, SkeletonStoreRow } from '../../../components/common';
import OrderCard from '../../../components/order/OrderCard';
import { flattenPages } from '../../../hooks/useCatalog';
import { isActive, useOrders } from '../../../hooks/useOrders';
import { colors, spacing } from '../../../theme';

const TABS = ['all', 'active', 'completed', 'cancelled'];

export default function MyOrdersScreen({ navigation }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('all');
  const orders = useOrders(tab === 'all' ? undefined : tab);
  const list = flattenPages(orders.data);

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
          tab === 'all'
            ? {
                icon: 'receipt-outline',
                title: t('orders.emptyTitle'),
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
              paymentStatusLabel={item.paymentStatusLabel}
              onPress={() => navigation.navigate('OrderDetails', { orderId: item.id })}
              onTrack={isActive(item.status) ? () => navigation.navigate('OrderTracking', { orderId: item.id }) : undefined}
              trackLabel={item.fulfilment === 'pickup' ? t('track.viewPickup') : t('track.track')}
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

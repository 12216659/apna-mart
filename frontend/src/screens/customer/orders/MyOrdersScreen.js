// My Orders (F6, basic): the customer's orders from GET /orders with status tabs, pagination and
// pull-to-refresh. Tapping an order opens the order summary (full details + tracking in F9).
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AsyncContent, CartButton, Header, Screen, SegmentedTabs, SkeletonStoreRow } from '../../../components/common';
import OrderCard from '../../../components/order/OrderCard';
import { flattenPages } from '../../../hooks/useCatalog';
import { useOrders } from '../../../hooks/useOrders';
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
            ? { icon: 'receipt-outline', title: t('orders.emptyTitle'), body: t('orders.emptyBody'), actionLabel: t('product.browseStores'), onAction: () => navigation.navigate('StoresTab') }
            : { icon: 'receipt-outline', title: t(`orders.empty.${tab}`), body: '' }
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
              orderNumber={item.orderNumber}
              storeName={item.storeName}
              placedAt={item.placedAt}
              itemCount={item.itemCount}
              total={item.total}
              status={item.status}
              paymentStatusLabel={item.paymentStatusLabel}
              onPress={() => navigation.navigate('OrderConfirmation', { orderId: item.id })}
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

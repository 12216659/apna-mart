// Stores tab: stores within 500 m with category + open/delivery/pickup filters (backend-filtered).
// The category filter lives in route params so Home/Categories can deep-link into it.
import { useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AsyncContent, Card, CartButton, Chip, Header, Screen, SkeletonStoreRow } from '../../../components/common';
import StoreCard from '../../../components/store/StoreCard';
import { SERVICE_RADIUS_METRES } from '../../../config/constants';
import { formatDistance } from '../../../utils/format';
import { flattenPages, useCategories, useNearbyStores } from '../../../hooks/useCatalog';
import { colors, spacing } from '../../../theme';

const TOGGLES = ['openNow', 'delivery', 'pickup'];

export default function NearbyStoresScreen({ navigation, route }) {
  const { t } = useTranslation();
  const categoryId = route.params?.categoryId ?? null;
  const [toggles, setToggles] = useState({});
  const categories = useCategories();
  const filters = {
    categoryId: categoryId || undefined,
    ...Object.fromEntries(Object.entries(toggles).filter(([, v]) => v)),
  };
  const stores = useNearbyStores(filters);
  const list = flattenPages(stores.data);
  const filtered = Boolean(categoryId) || Object.values(toggles).some(Boolean);

  const clearFilters = () => {
    setToggles({});
    navigation.setParams({ categoryId: undefined });
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title={t('stores.title')}
        subtitle={t('home.radiusShort', {
          radius: formatDistance(SERVICE_RADIUS_METRES),
        })}
        right={<CartButton onPress={() => navigation.navigate('Cart')} />}
      >
        {/* Category shortcuts on the green header (as Home's tab strip); availability filters below. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipScroll}>
          <Chip label={t('stores.all')} selected={!categoryId} onPress={() => navigation.setParams({ categoryId: undefined })} />
          {(categories.data || []).map((c) => (
            <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => navigation.setParams({ categoryId: c.id })} />
          ))}
        </ScrollView>
      </Header>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toggles} style={styles.chipScroll}>
        {TOGGLES.map((key) => (
          <Chip key={key} label={t(`stores.${key}`)} selected={Boolean(toggles[key])} onPress={() => setToggles((s) => ({ ...s, [key]: !s[key] }))} />
        ))}
      </ScrollView>

      <AsyncContent
        loading={stores.isLoading}
        error={stores.error}
        onRetry={stores.refetch}
        isEmpty={!list.length}
        loadingView={
          <View>
            <SkeletonStoreRow />
            <SkeletonStoreRow />
            <SkeletonStoreRow />
          </View>
        }
        empty={
          filtered
            ? {
                icon: 'filter-outline',
                title: t('stores.emptyFiltered'),
                body: '',
                actionLabel: t('stores.clearFilters'),
                onAction: clearFilters,
              }
            : {
                icon: 'storefront-outline',
                title: t('home.noStoresTitle'),
                body: t('home.noStoresBody'),
                actionLabel: t('home.changeLocation'),
                onAction: () => navigation.navigate('AddressList', { mode: 'select' }),
              }
        }
      >
        <FlatList
          data={list}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          refreshing={stores.isRefetching && !stores.isFetchingNextPage}
          onRefresh={stores.refetch}
          onEndReachedThreshold={0.4}
          onEndReached={() => stores.hasNextPage && !stores.isFetchingNextPage && stores.fetchNextPage()}
          ListFooterComponent={stores.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <Card padded={false} style={styles.card}>
              <View style={styles.cardInner}>
                <StoreCard {...item} onPress={() => navigation.navigate('StoreDetails', { storeId: item.id })} />
              </View>
            </Card>
          )}
        />
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipScroll: { flexGrow: 0, marginHorizontal: -spacing.screen },
  chips: {
    gap: spacing.sm,
    paddingHorizontal: spacing.screen,
    alignItems: 'center',
  },
  toggles: {
    gap: spacing.sm,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.md,
    alignItems: 'center',
  },
  list: { paddingBottom: 96 }, // room for the floating cart bar
  card: { marginBottom: spacing.md },
  cardInner: { paddingHorizontal: spacing.md },
  more: { marginVertical: spacing.lg },
});

// Stores tab: stores whose service range covers the selected location, with category + open/delivery/pickup filters (backend-filtered).
// The category filter lives in route params so Home/Categories can deep-link into it.
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, BottomSheet, Card, CartButton, Chip, Header, Screen, SkeletonStoreRow } from '../../../components/common';
import StoreCard from '../../../components/store/StoreCard';
import { flattenPages, useCategories, useNearbyStores } from '../../../hooks/useCatalog';
import { colors, spacing } from '../../../theme';

const TOGGLES = ['openNow', 'delivery', 'pickup'];

export default function NearbyStoresScreen({ navigation, route }) {
  const { t } = useTranslation();
  const categoryId = route.params?.categoryId ?? null;
  const [toggles, setToggles] = useState({});
  const [sheetOpen, setSheetOpen] = useState(false);
  const categories = useCategories();
  const filters = {
    categoryId: categoryId || undefined,
    ...Object.fromEntries(Object.entries(toggles).filter(([, v]) => v)),
  };
  const stores = useNearbyStores(filters);
  const list = flattenPages(stores.data);
  const filtered = Boolean(categoryId) || Object.values(toggles).some(Boolean);

  const options = [{ id: null, name: t('stores.all') }, ...(categories.data || [])];
  const category = categoryId ? options.find((c) => c.id === categoryId) : null;

  const chooseCategory = (id) => {
    navigation.setParams({ categoryId: id ?? undefined });
    setSheetOpen(false);
  };
  const clearFilters = () => {
    setToggles({});
    navigation.setParams({ categoryId: undefined });
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('stores.title')} subtitle={t('home.radiusShort')} right={<CartButton onPress={() => navigation.navigate('Cart')} />} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toggles} style={styles.chipScroll}>
        {/* Opens the category list; shows the chosen category while one is applied. */}
        <Chip icon="options-outline" label={category?.name || t('common.filter')} selected={Boolean(categoryId)} onPress={() => setSheetOpen(true)} testID="stores-filter" />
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

      <BottomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={t('common.filter')}>
        {options.map((c) => {
          const selected = c.id === categoryId;
          return (
            <Pressable key={c.id ?? 'all'} onPress={() => chooseCategory(c.id)} accessibilityRole="button" accessibilityState={{ selected }} style={styles.option} testID={`stores-filter-${c.id ?? 'all'}`}>
              <AppText variant={selected ? 'bodyMedium' : 'body'} color={selected ? colors.primaryDark : colors.textPrimary} style={styles.optionLabel}>
                {c.name}
              </AppText>
              {selected ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipScroll: { flexGrow: 0, marginHorizontal: -spacing.screen },
  toggles: {
    gap: spacing.sm,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.md,
    alignItems: 'center',
  },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, borderBottomWidth: 1, borderBottomColor: colors.border },
  optionLabel: { flex: 1 },
  list: { paddingBottom: 96 }, // room for the floating cart bar
  card: { marginBottom: spacing.md },
  cardInner: { paddingHorizontal: spacing.md },
  more: { marginVertical: spacing.lg },
});

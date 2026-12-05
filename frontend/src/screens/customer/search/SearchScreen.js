// Search stores + products at stores that serve the selected location. Recent searches (device), popular searches (backend),
// Products/Stores tabs, in-stock filter, sort, infinite pagination.
import { useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Chip, ConfirmDialog, Header, Screen, SearchBar, SegmentedTabs, SkeletonStoreRow } from '../../../components/common';
import ProductRow from '../../../components/product/ProductRow';
import StoreCard from '../../../components/store/StoreCard';
import useDebounce from '../../../hooks/useDebounce';
import useCartActions from '../../../hooks/useCartActions';
import { flattenPages, usePopularSearches, useRecentSearches, useSearch } from '../../../hooks/useCatalog';
import { SEARCH_DEBOUNCE_MS } from '../../../config/constants';
import { colors, radius, shadows, spacing } from '../../../theme';

const SORTS = [
  ['relevance', 'search.sortRelevance'],
  ['price_asc', 'search.sortPriceLow'],
  ['price_desc', 'search.sortPriceHigh'],
  ['distance', 'search.sortDistance'],
];

function Suggestions({ title, items, onPick, onClear, clearLabel }) {
  if (!items?.length) return null;
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <AppText variant="h3" style={styles.flex}>
          {title}
        </AppText>
        {onClear ? (
          <AppText variant="bodySm" color={colors.primary} onPress={onClear} accessibilityRole="button">
            {clearLabel}
          </AppText>
        ) : null}
      </View>
      <View style={styles.chipsWrap}>
        {items.map((term) => (
          <Chip key={term} label={term} icon="search" onPress={() => onPick(term)} />
        ))}
      </View>
    </View>
  );
}

export default function SearchScreen({ navigation }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [type, setType] = useState('products');
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState('relevance');
  const q = useDebounce(text, SEARCH_DEBOUNCE_MS);
  const recent = useRecentSearches();
  const popular = usePopularSearches();
  const results = useSearch({
    q,
    type,
    inStock: type === 'products' ? inStock : undefined,
    sort: type === 'products' ? sort : 'distance',
  });
  const cart = useCartActions();
  const list = flattenPages(results.data);
  const searching = q.trim().length >= 2;

  const pick = (term) => {
    setText(term);
    recent.add(term);
    Keyboard.dismiss();
  };
  const remember = () => searching && recent.add(q);

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header back center={<SearchBar value={text} onChangeText={setText} onSubmit={remember} placeholder={t('search.placeholder')} autoFocus elevated testID="search-input" />} />

      {!searching ? (
        <ScrollView keyboardShouldPersistTaps="handled">
          {text.trim().length === 1 ? (
            <AppText variant="caption" color={colors.textSecondary} style={styles.hint}>
              {t('search.minChars')}
            </AppText>
          ) : null}
          <Suggestions title={t('search.recent')} items={recent.recent} onPick={pick} onClear={recent.clear} clearLabel={t('search.clearRecent')} />
          <Suggestions title={t('search.popular')} items={popular.data} onPick={pick} />
        </ScrollView>
      ) : (
        <>
          <SegmentedTabs
            value={type}
            onChange={setType}
            tabs={[
              { key: 'products', label: t('search.products') },
              { key: 'stores', label: t('search.stores') },
            ]}
          />
          {type === 'products' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filters}>
              <Chip label={t('search.inStockOnly')} icon="checkmark-circle-outline" selected={inStock} onPress={() => setInStock((v) => !v)} />
              {SORTS.map(([key, label]) => (
                <Chip key={key} label={t(label)} selected={sort === key} onPress={() => setSort(key)} />
              ))}
            </ScrollView>
          ) : null}
          <AsyncContent
            loading={results.isLoading}
            error={results.error}
            onRetry={results.refetch}
            isEmpty={!list.length}
            loadingView={
              <View>
                <SkeletonStoreRow />
                <SkeletonStoreRow />
              </View>
            }
            empty={{
              icon: 'search-outline',
              title: t('search.noResults', { q: q.trim() }),
              body: t('search.noResultsBody'),
            }}
          >
            <FlatList
              data={list}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              onScrollBeginDrag={() => {
                Keyboard.dismiss();
                remember();
              }}
              contentContainerStyle={styles.list}
              onEndReachedThreshold={0.4}
              onEndReached={() => results.hasNextPage && !results.isFetchingNextPage && results.fetchNextPage()}
              ListFooterComponent={results.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
              renderItem={({ item }) =>
                type === 'stores' ? (
                  <View style={styles.resultCard}>
                    <StoreCard
                      {...item}
                      onPress={() => (
                        remember(),
                        navigation.navigate('StoreDetails', {
                          storeId: item.id,
                        })
                      )}
                    />
                  </View>
                ) : (
                  <ProductRow
                    product={item}
                    quantityInCart={cart.quantityOf(item)}
                    busy={cart.isBusy(item)}
                    onPress={() => (
                      remember(),
                      navigation.navigate('ProductDetails', {
                        storeId: item.storeId,
                        productId: item.productId,
                      })
                    )}
                    onAdd={() => (remember(), cart.add(item))}
                    onIncrement={() => cart.increment(item)}
                    onDecrement={() => cart.decrement(item)}
                  />
                )
              }
            />
          </AsyncContent>
        </>
      )}
      <ConfirmDialog {...cart.switchDialog} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  resultCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
    ...shadows.card,
  },
  hint: { marginTop: spacing.sm },
  section: { marginTop: spacing.xl },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  filterScroll: { flexGrow: 0, marginHorizontal: -spacing.screen },
  filters: {
    gap: spacing.sm,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.sm,
  },
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
});

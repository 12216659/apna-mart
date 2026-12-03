// Categories (reference: left phone "Groceries / Collections" masonry grid). Admin-managed data.
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AsyncContent, CartButton, Header, Screen, Skeleton } from '../../../components/common';
import CollectionCard from '../../../components/product/CollectionCard';
import { useCategories } from '../../../hooks/useCatalog';
import { categoryIcon } from '../../../utils/categoryIcon';
import { radius, spacing } from '../../../theme';

export default function CategoriesScreen({ navigation }) {
  const { t } = useTranslation();
  const categories = useCategories();
  const list = categories.data || [];
  const left = list.filter((_, i) => i % 2 === 0);
  const right = list.filter((_, i) => i % 2 === 1);
  const open = (c) => navigation.navigate('CustomerTabs', { screen: 'StoresTab', params: { categoryId: c.id } });

  const column = (items, startTall) =>
    items.map((c, i) => (
      <CollectionCard
        key={c.id}
        id={c.id}
        title={c.name}
        imageUrl={c.imageUrl}
        fallbackIcon={categoryIcon(c.slug)}
        tall={(i % 2 === 0) === startTall}
        actionIcon="arrow-forward"
        actionLabel={t('categories.storesFor', { category: c.name })}
        onPress={() => open(c)}
        onAction={() => open(c)}
      />
    ));

  return (
    <Screen>
      <Header back title={t('categories.title')} subtitle={t('categories.subtitle')} right={<CartButton onPress={() => navigation.navigate('Cart')} />} />
      <AsyncContent
        loading={categories.isLoading}
        error={categories.error}
        onRetry={categories.refetch}
        isEmpty={!list.length}
        loadingView={
          <View style={styles.cols}>
            <View style={styles.col}>
              <Skeleton height={236} borderRadius={radius.xl} />
            </View>
            <View style={styles.col}>
              <Skeleton height={196} borderRadius={radius.xl} />
            </View>
          </View>
        }
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={styles.cols}>
            <View style={styles.col}>{column(left, true)}</View>
            <View style={styles.col}>{column(right, false)}</View>
          </View>
        </ScrollView>
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxxl },
  cols: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  col: { flex: 1 },
});

// Delivery history & earnings (F8): today / last 7 days summary and completed deliveries.
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Card, Header, Screen, SkeletonStoreRow } from '../../components/common';
import { flattenPages } from '../../hooks/useCatalog';
import { useDeliveryHistory } from '../../hooks/useDelivery';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { colors, spacing } from '../../theme';

function Summary({ title, s }) {
  const { t } = useTranslation();
  return (
    <Card style={styles.summary}>
      <AppText variant="caption" color={colors.textSecondary}>
        {title}
      </AppText>
      <AppText variant="h2" color={colors.primaryDark}>
        {formatCurrency(s?.earnings ?? 0)}
      </AppText>
      <AppText variant="caption" color={colors.textSecondary}>
        {t('rider.history.count', { count: s?.deliveries ?? 0 })}
      </AppText>
    </Card>
  );
}

export default function DeliveryHistoryScreen({ navigation }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const history = useDeliveryHistory();
  const list = flattenPages(history.data);
  const summary = history.data?.pages?.[0]?.summary;

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('rider.history.title')} />
      <View style={styles.summaries}>
        <Summary title={t('shop.dash.today')} s={summary?.today} />
        <Summary title={t('shop.earn.ranges.week')} s={summary?.week} />
      </View>
      <AsyncContent
        loading={history.isLoading}
        error={history.error}
        onRetry={history.refetch}
        isEmpty={!list.length}
        loadingView={<SkeletonStoreRow />}
        empty={{ icon: 'time-outline', title: t('rider.history.empty'), body: t('rider.history.emptyBody') }}
      >
        <FlatList
          data={list}
          keyExtractor={(h) => h.orderId}
          contentContainerStyle={styles.list}
          refreshing={history.isRefetching && !history.isFetchingNextPage}
          onRefresh={history.refetch}
          onEndReachedThreshold={0.4}
          onEndReached={() => history.hasNextPage && !history.isFetchingNextPage && history.fetchNextPage()}
          ListFooterComponent={history.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => navigation.navigate('AssignmentDetails', { assignmentId: item.orderId })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.flex}>
                <AppText variant="bodyMedium" numberOfLines={1}>
                  {`#${item.orderNumber} · ${item.storeName}`}
                </AppText>
                <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
                  {[formatDateTime(item.deliveredAt, lang), item.dropArea].filter(Boolean).join(' · ')}
                </AppText>
              </View>
              <View style={styles.right}>
                <AppText variant="h3" color={colors.primaryDark}>
                  {formatCurrency(item.earning)}
                </AppText>
                {item.cashCollected > 0 ? (
                  <AppText variant="caption" color={colors.textSecondary}>
                    {t('rider.history.cash', { amount: formatCurrency(item.cashCollected) })}
                  </AppText>
                ) : null}
              </View>
            </Pressable>
          )}
        />
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaries: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  summary: { flex: 1 },
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  pressed: { opacity: 0.8 },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
});

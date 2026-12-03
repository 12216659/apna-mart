// Stock history for one product (F7): every change with reason, note / order number and the
// balance after it, newest first. params: { id, name }
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Header, Screen, SkeletonStoreRow } from '../../components/common';
import { flattenPages } from '../../hooks/useCatalog';
import { useStockHistory } from '../../hooks/useShop';
import { useLanguage } from '../../context/LanguageContext';
import { formatDateTime } from '../../utils/format';
import { colors, spacing } from '../../theme';

export default function StockHistoryScreen({ route }) {
  const { id, name } = route.params || {};
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const history = useStockHistory(id);
  const list = flattenPages(history.data);

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('shop.inv.historyTitle')} subtitle={name} back large={false} />
      <AsyncContent
        loading={history.isLoading}
        error={history.error}
        onRetry={history.refetch}
        isEmpty={!list.length}
        loadingView={<SkeletonStoreRow />}
        empty={{ icon: 'time-outline', title: t('shop.inv.noHistory'), body: '' }}
      >
        <FlatList
          data={list}
          keyExtractor={(h) => h.id}
          contentContainerStyle={styles.list}
          onEndReachedThreshold={0.4}
          onEndReached={() => history.hasNextPage && !history.isFetchingNextPage && history.fetchNextPage()}
          ListFooterComponent={history.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppText variant="bodyMedium">{t(`shop.inv.reasons.${item.reason}`, { defaultValue: item.reason })}</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {[formatDateTime(item.at, lang), item.orderNumber ? `#${item.orderNumber}` : null, item.note].filter(Boolean).join(' · ')}
                </AppText>
              </View>
              <View style={styles.right}>
                <AppText variant="h3" color={item.change < 0 ? colors.danger : colors.primary}>
                  {item.change > 0 ? `+${item.change}` : `−${Math.abs(item.change)}`}
                </AppText>
                {item.balance != null ? (
                  <AppText variant="caption" color={colors.textSecondary}>
                    {t('shop.inv.balance', { count: item.balance })}
                  </AppText>
                ) : null}
              </View>
            </View>
          )}
        />
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
});

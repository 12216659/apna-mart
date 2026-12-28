// Notification centre (F11), shared by customers, shopkeepers and delivery partners.
// Newest first, unread rows tinted; tapping marks it read and opens the related screen.
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Button, Header, Screen, SkeletonStoreRow } from '../../components/common';
import { notificationTarget } from '../../components/common/NotificationBanner';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { notificationText } from '../../context/NotificationContext';
import { flattenPages } from '../../hooks/useCatalog';
import { useNotificationActions, useNotificationList } from '../../hooks/useNotificationList';
import { formatDateTime } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

const ICONS = {
  welcome: 'happy-outline',
  order_preparing: 'cube-outline',
  account_suspended: 'alert-circle-outline',
  support_reply: 'chatbubble-ellipses-outline',
  order_placed: 'receipt-outline',
  order_accepted: 'checkmark-circle-outline',
  order_rejected: 'close-circle-outline',
  order_ready_pickup: 'bag-check-outline',
  partner_assigned: 'bicycle-outline',
  out_for_delivery: 'bicycle-outline',
  order_delivered: 'home-outline',
  order_collected: 'bag-check-outline',
  order_collected_by_partner: 'bag-check-outline',
  order_pickup_verified: 'shield-checkmark-outline',
  order_cancelled_admin: 'close-circle-outline',
  payment_late: 'card-outline',
  payment_refunded: 'card-outline',
  new_order: 'notifications-outline',
  customer_arrived: 'walk-outline',
  order_cancelled_by_customer: 'close-circle-outline',
  delivery_request: 'navigate-outline',
  application_approved: 'shield-checkmark-outline',
  application_rejected: 'alert-circle-outline',
  range_request_approved: 'resize-outline',
  range_request_rejected: 'alert-circle-outline',
};

export function NotificationRow({ item, onPress, lang }) {
  const { t } = useTranslation();
  const { title, body } = notificationText(item, t);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.read ? '' : `${t('notifications.unread')}. `}${title}. ${body}`}
      style={({ pressed }) => [styles.row, !item.read && styles.unread, pressed && styles.pressed]}
      testID={`notification-${item.id}`}
    >
      <View style={[styles.icon, !item.read && styles.iconUnread]}>
        <Ionicons name={ICONS[item.type] || 'notifications-outline'} size={20} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <AppText variant={item.read ? 'bodyMedium' : 'label'} numberOfLines={1}>
          {title}
        </AppText>
        {body ? (
          <AppText variant="bodySm" color={colors.textSecondary} numberOfLines={3}>
            {body}
          </AppText>
        ) : null}
        <AppText variant="caption" color={colors.textSecondary} style={styles.time}>
          {formatDateTime(item.createdAt, lang)}
        </AppText>
      </View>
      {!item.read ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

export default function NotificationsScreen({ navigation }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { user } = useAuth();
  const list = useNotificationList();
  const { markRead, markAllRead } = useNotificationActions();
  const items = flattenPages(list.data);
  const anyUnread = items.some((n) => !n.read);

  const open = (n) => {
    if (!n.read) markRead.mutate(n.id);
    const target = notificationTarget(n, user?.role);
    if (target) navigation.navigate(...target);
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title={t('notifications.title')}
        back
        large={false}
        right={
          anyUnread ? (
            <Button title={t('notifications.markAll')} variant="ghost" size="sm" onPress={() => markAllRead.mutate()} loading={markAllRead.isPending} testID="notifications-mark-all" />
          ) : null
        }
      />
      <AsyncContent
        loading={list.isLoading}
        error={list.error}
        onRetry={list.refetch}
        isEmpty={!items.length}
        loadingView={
          <View>
            <SkeletonStoreRow />
            <SkeletonStoreRow />
            <SkeletonStoreRow />
          </View>
        }
        empty={{ icon: 'notifications-off-outline', title: t('notifications.emptyTitle'), body: t('notifications.emptyBody') }}
      >
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.list}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={list.refetch}
          onEndReachedThreshold={0.4}
          onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
          ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => <NotificationRow item={item} lang={lang} onPress={() => open(item)} />}
        />
      </AsyncContent>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  unread: { backgroundColor: colors.primaryTint },
  pressed: { backgroundColor: colors.surfaceMuted },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  iconUnread: { backgroundColor: colors.surface },
  flex: { flex: 1 },
  time: { marginTop: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: spacing.sm },
});

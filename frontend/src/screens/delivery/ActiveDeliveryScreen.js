// "Assigned" tab (F8): the partner's current delivery, or a prompt to pick one up.
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState, ErrorState, Header, Screen, Skeleton } from '../../components/common';
import AssignmentView from '../../components/delivery/AssignmentView';
import { useCurrentAssignment } from '../../hooks/useDelivery';
import { colors, radius, spacing } from '../../theme';

export default function ActiveDeliveryScreen({ navigation }) {
  const { t } = useTranslation();
  const current = useCurrentAssignment();
  const a = current.data;

  return (
    <Screen scroll={false} edges={['top', 'left', 'right']}>
      <Header title={a ? t('orders.orderNumber', { number: a.orderNumber }) : t('tabs.assigned')} large={!a} />
      {current.isLoading ? (
        <Skeleton height={260} borderRadius={radius.lg} />
      ) : current.error ? (
        <ErrorState error={current.error} onRetry={current.refetch} />
      ) : !a ? (
        <EmptyState icon="bicycle-outline" title={t('rider.active.none')} body={t('rider.active.noneBody')} actionLabel={t('tabs.dashboard')} onAction={() => navigation.navigate('DeliveryDashboard')} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={current.isRefetching} onRefresh={current.refetch} tintColor={colors.primary} />}>
          <AssignmentView
            assignment={a}
            onDelivered={(done) => navigation.navigate('CompletionResult', { orderId: done.orderId, earning: done.earning, cash: a.cashToCollect })} // cash due before the code was verified
            onReleased={() => navigation.navigate('DeliveryDashboard')}
          />
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ scroll: { paddingBottom: spacing.xxxl } });

// One past (or current) delivery, opened from History or a deep link (F8).
// params: { assignmentId } – the order id.
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Card, EmptyState, ErrorState, Header, Screen, Skeleton } from '../../components/common';
import AssignmentView from '../../components/delivery/AssignmentView';
import { useAssignment } from '../../hooks/useDelivery';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

export default function AssignmentDetailsScreen({ navigation, route }) {
  const id = route.params?.assignmentId;
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const q = useAssignment(id);
  const a = q.data;

  return (
    <Screen scroll={false}>
      <Header title={a ? t('orders.orderNumber', { number: a.orderNumber }) : t('rider.details')} back large={false} />
      {q.isLoading ? (
        <Skeleton height={260} borderRadius={radius.lg} />
      ) : q.error ? (
        q.error.code === 'NOT_FOUND' ? <EmptyState icon="bicycle-outline" title={t('rider.notFound')} body="" /> : <ErrorState error={q.error} onRetry={q.refetch} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {a.step === 'delivered' ? (
            <Card elevated style={styles.summary}>
              <View style={styles.row}>
                <AppText variant="bodySm" color={colors.textSecondary} style={styles.flex}>
                  {t('rider.history.deliveredAt', { time: formatDateTime(a.deliveredAt, lang) })}
                </AppText>
                <AppText variant="h3" color={colors.primaryDark}>
                  {formatCurrency(a.earning)}
                </AppText>
              </View>
            </Card>
          ) : null}
          <AssignmentView
            assignment={a}
            onDelivered={(done) => navigation.replace('CompletionResult', { orderId: done.orderId, earning: done.earning, cash: a.cashToCollect })}
            onReleased={() => navigation.goBack()}
          />
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxxl },
  summary: { marginBottom: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
});

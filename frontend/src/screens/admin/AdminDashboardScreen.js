// Admin dashboard (F10). Built around the admin's real job – clearing decisions – not KPI tiles:
// 1) the approvals queue with Approve / Reject in each row, 2) the "orders right now" pipeline bar,
// 3) today's numbers as one quiet line.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, ErrorState, Skeleton, useToast } from '../../components/common';
import { AdminPage, AdminSection, PipelineBar, ReasonSheet, tabular } from '../../components/admin/AdminKit';
import ApplicationRow from '../../components/admin/ApplicationRow';
import { useAdminDashboard, useAdminMutations } from '../../hooks/useAdmin';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

function Figure({ value, label }) {
  return (
    <View style={styles.figure}>
      <AppText variant="h2" style={tabular}>
        {value}
      </AppText>
      <AppText variant="caption" color={colors.textSecondary}>
        {label}
      </AppText>
    </View>
  );
}

export default function AdminDashboardScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const dash = useAdminDashboard();
  const { approve, reject } = useAdminMutations();
  const [rejecting, setRejecting] = useState(null);
  const d = dash.data;

  const doApprove = async (app) => {
    try {
      await approve.mutateAsync(app.id);
      toast.show(t(app.type === 'store' ? 'admin.app.approvedStore' : 'admin.app.approvedPartner', { name: app.type === 'store' ? app.store.name : app.applicant.name }), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };
  const doReject = async (reason) => {
    try {
      await reject.mutateAsync({ id: rejecting.id, reason });
      toast.show(t('admin.app.rejected'), 'info');
      setRejecting(null);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <AdminPage title={t('admin.dash.title', { name: user?.fullName?.split(' ')[0] ?? '' })} refreshing={dash.isRefetching} onRefresh={dash.refetch}>
      {dash.error && !d ? (
        <ErrorState error={dash.error} onRetry={dash.refetch} />
      ) : !d ? (
        <View>
          <Skeleton height={140} borderRadius={radius.md} />
          <Skeleton height={90} borderRadius={radius.md} style={styles.gapLg} />
        </View>
      ) : (
        <>
          <AdminSection title={t('admin.dash.waiting')} count={d.queue.length} style={styles.first}>
            {d.queue.length ? (
              <View style={styles.list}>
                {d.queue.map((app, i) => (
                  <View key={app.id} style={i > 0 && styles.divider}>
                    <ApplicationRow
                      app={app}
                      busy={approve.isPending && approve.variables === app.id}
                      onApprove={() => doApprove(app)}
                      onReject={() => setRejecting(app)}
                      onOpen={() => navigation.navigate('AdminApplicationDetail', { id: app.id })}
                    />
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.clear}>
                <AppText variant="bodyMedium">{t('admin.dash.allClear')}</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {t('admin.dash.allClearBody')}
                </AppText>
              </View>
            )}
          </AdminSection>

          <AdminSection
            title={t('admin.dash.pipeline')}
            right={<Button title={t('admin.dash.allOrders')} variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.navigate('AdminOrders')} />}
          >
            <View style={styles.panel}>
              <PipelineBar stages={d.pipeline} />
            </View>
          </AdminSection>

          <AdminSection title={t('admin.dash.today')}>
            <View style={styles.figures}>
              <Figure value={d.today.orders} label={t('admin.dash.orders')} />
              <Figure value={formatCurrency(d.today.gmv)} label={t('admin.dash.sales')} />
              <Figure value={d.today.completed} label={t('admin.dash.completed')} />
              <Figure value={formatCurrency(d.today.commission)} label={t('admin.dash.commission')} />
            </View>
            <AppText variant="caption" color={colors.textMuted} style={styles.gapSm}>
              {t('admin.dash.network', { customers: d.counts.customers, stores: d.counts.activeStores, partners: d.counts.partners, online: d.counts.partnersOnline })}
            </AppText>
          </AdminSection>
        </>
      )}

      <ReasonSheet
        visible={Boolean(rejecting)}
        title={t('admin.app.rejectTitle')}
        body={t('admin.app.rejectBody')}
        confirmLabel={t('admin.app.reject')}
        presets={rejecting?.type === 'store' ? ['outsideArea', 'incompleteDetails', 'duplicate'] : ['incompleteDetails', 'vehicleNotValid', 'duplicate']}
        busy={reject.isPending}
        onConfirm={doReject}
        onClose={() => setRejecting(null)}
        testID="reject-app"
      />
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 0 },
  gapSm: { marginTop: spacing.sm },
  gapLg: { marginTop: spacing.lg },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  clear: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
  panel: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxl, paddingVertical: spacing.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  figure: { minWidth: 110 },
});

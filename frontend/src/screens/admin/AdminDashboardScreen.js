// Admin dashboard: what the platform looks like now (live counts from the database, each opening its
// list), then the approvals queue with Approve / Reject in each row. Live orders are deliberately not
// here: shops and delivery partners run them; the admin opens single orders from a person or store.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, ErrorState, Skeleton, useToast } from '../../components/common';
import { AdminPage, AdminRow, AdminSection, ReasonSheet, tabular } from '../../components/admin/AdminKit';
import ApplicationRow from '../../components/admin/ApplicationRow';
import { useAdminDashboard, useAdminMutations } from '../../hooks/useAdmin';
import { useAuth } from '../../context/AuthContext';
import useResponsive from '../../hooks/useResponsive';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { useLanguage } from '../../context/LanguageContext';
import { colors, radius, spacing } from '../../theme';

/** One count that opens its list. `lines`: [[label, value, isWarning]]. */
function Stat({ icon, label, value, lines, onPress, testID }) {
  const { isTablet } = useResponsive();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[`${label}: ${value}`, ...lines.map(([l, v]) => `${l}: ${v}`)].join(', ')}
      style={({ pressed, hovered }) => [styles.stat, isTablet && styles.statWide, hovered && styles.statHover, pressed && styles.statPressed]}
      testID={testID}
    >
      <View style={styles.statHead}>
        <Ionicons name={icon} size={18} color={colors.primaryDark} />
        <AppText variant="label" color={colors.textSecondary} style={styles.flex}>
          {label}
        </AppText>
      </View>
      <AppText variant="h1" style={tabular}>
        {value}
      </AppText>
      <View style={styles.statLines}>
        {lines.map(([l, v, warn]) => (
          <AppText key={l} variant="caption" color={warn && v > 0 ? colors.danger : colors.textSecondary} style={tabular}>
            {`${v} ${l}`}
          </AppText>
        ))}
      </View>
    </Pressable>
  );
}

function Stats({ s, navigation }) {
  const { t } = useTranslation();
  const go = (route, params) => () => navigation.navigate(route, params);
  const active = t('admin.dash.active');
  const suspended = t('admin.dash.suspended');
  return (
    <View style={styles.stats}>
      <Stat icon="people-outline" label={t('admin.dash.users')} value={s.users.total} lines={[[active, s.users.active], [suspended, s.users.suspended, true]]} onPress={go('AdminCustomers')} testID="stat-users" />
      <Stat icon="person-outline" label={t('admin.shopkeepers')} value={s.shopkeepers} lines={[[t('admin.dash.registered'), s.shopkeepers]]} onPress={go('AdminStores', { tab: 'active' })} testID="stat-shopkeepers" />
      <Stat icon="storefront-outline" label={t('admin.dash.shops')} value={s.stores.total} lines={[[active, s.stores.active], [t('admin.dash.hiddenShops'), s.stores.suspended, true]]} onPress={go('AdminStores', { tab: 'stores' })} testID="stat-stores" />
      <Stat icon="bicycle-outline" label={t('admin.delivery')} value={s.partners.total} lines={[[active, s.partners.active]]} onPress={go('AdminDelivery', { tab: 'active' })} testID="stat-partners" />
      <Stat icon="pricetags-outline" label={t('admin.prod.tab')} value={s.products.total} lines={[[t('admin.dash.hidden'), s.products.blocked, true]]} onPress={go('AdminProducts', { tab: 'products' })} testID="stat-products" />
    </View>
  );
}

export default function AdminDashboardScreen({ navigation }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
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
          <Stats s={d.stats} navigation={navigation} />
          {d.refunds?.length ? (
            <AdminSection title={t('admin.refund.waiting')} count={d.pending.refunds}>
              <View style={styles.list}>
                {d.refunds.map((r, i) => (
                  <View key={r.orderId} style={i > 0 && styles.divider}>
                    <AdminRow
                      waiting
                      title={`${t('orders.orderNumber', { number: r.orderNumber })}, ${r.customerName}`}
                      subtitle={[r.storeName, formatDateTime(r.requestedAt, lang), r.failed ? t('admin.refund.declined') : null].filter(Boolean).join(' · ')}
                      meta={formatCurrency(r.amount)}
                      onPress={() => navigation.navigate('AdminOrderDetail', { id: r.orderId })}
                      testID={`refund-${r.orderId}`}
                    />
                  </View>
                ))}
              </View>
            </AdminSection>
          ) : null}
          <AdminSection title={t('admin.dash.waiting')} count={d.pending.stores + d.pending.partners}>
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
  flex: { flex: 1 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  stat: { flexGrow: 1, flexBasis: 140, minHeight: 112, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  statWide: { flexBasis: 170, padding: spacing.lg },
  statHover: { borderColor: colors.primary },
  statPressed: { backgroundColor: colors.surfaceMuted },
  statHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  statLines: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, marginTop: 2 },
  gapLg: { marginTop: spacing.lg },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  clear: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
});

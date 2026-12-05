// Admin detail pages (F10): store, person (customer / partner / shopkeeper) and order.
// Every consequential action asks for a reason (shown to the affected person where relevant).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Chip, EmptyState, ErrorState, InlineAlert, Skeleton, useToast } from '../../components/common';
import { AdminPage, AdminRow, AdminSection, ReasonSheet, tabular } from '../../components/admin/AdminKit';
import CredentialsCard from '../../components/admin/CredentialsCard';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import CartItemRow from '../../components/order/CartItemRow';
import OrderTimeline from '../../components/order/OrderTimeline';
import PriceBreakdown from '../../components/order/PriceBreakdown';
import StatusBadge from '../../components/order/StatusBadge';
import { useAdminItem, useAdminMutations } from '../../hooks/useAdmin';
import { buildSteps } from '../../hooks/useOrders';
import { useLanguage } from '../../context/LanguageContext';
import { formatAddress } from '../../utils/address';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDateTime, formatRange } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

export function Facts({ rows }) {
  return (
    <View style={styles.facts}>
      {rows.filter(Boolean).map(([label, value]) => (
        <View key={label} style={styles.fact}>
          <AppText variant="caption" color={colors.textSecondary} style={styles.factLabel}>
            {label}
          </AppText>
          <AppText variant="bodyMedium" style={[styles.flex, tabular]}>
            {value}
          </AppText>
        </View>
      ))}
    </View>
  );
}

export function Loading({ title, back }) {
  return (
    <AdminPage title={title} actions={back}>
      <Skeleton height={180} borderRadius={radius.md} />
    </AdminPage>
  );
}

export function BackButton({ navigation }) {
  const { t } = useTranslation();
  return <Button title={t('common.back')} icon="chevron-back" variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.goBack()} />;
}

function RecentOrders({ orders, navigation }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  if (!orders?.length)
    return (
      <AppText variant="bodySm" color={colors.textSecondary}>
        {t('admin.empty.orders')}
      </AppText>
    );
  return (
    <View style={styles.list}>
      {orders.map((o, i) => (
        <View key={o.id} style={i > 0 && styles.divider}>
          <AdminRow
            title={`#${o.orderNumber}  ${o.storeName}`}
            subtitle={formatDateTime(o.placedAt, lang)}
            pill={<StatusBadge status={o.status} />}
            meta={formatCurrency(o.total)}
            onPress={() => navigation.navigate('AdminOrderDetail', { id: o.id })}
          />
        </View>
      ))}
    </View>
  );
}

export function AdminStoreDetailScreen({ navigation, route }) {
  const { t } = useTranslation();
  const toast = useToast();
  const q = useAdminItem('store', route.params?.id);
  const { setStoreActive } = useAdminMutations();
  const [deactivating, setDeactivating] = useState(false);
  const s = q.data;
  const back = <BackButton navigation={navigation} />;
  if (q.isLoading) return <Loading title={t('admin.stores')} back={back} />;
  if (q.error || !s)
    return (
      <AdminPage title={t('admin.stores')} actions={back}>
        {q.error?.code === 'NOT_FOUND' ? <EmptyState icon="storefront-outline" title={t('store.notFound')} body="" /> : <ErrorState error={q.error} onRetry={q.refetch} />}
      </AdminPage>
    );

  const toggle = async (active, reason) => {
    try {
      await setStoreActive.mutateAsync({ id: s.id, active, reason });
      setDeactivating(false);
      toast.show(active ? t('admin.store.activated', { name: s.name }) : t('admin.store.deactivated', { name: s.name }), active ? 'success' : 'info');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <AdminPage
      title={s.name}
      subtitle={s.address}
      actions={
        <>
          {back}
          {s.isActive ? (
            <Button title={t('admin.store.deactivate')} variant="outline" size="sm" fullWidth={false} onPress={() => setDeactivating(true)} testID="store-deactivate" />
          ) : (
            <Button title={t('admin.store.activate')} size="sm" fullWidth={false} loading={setStoreActive.isPending} onPress={() => toggle(true)} testID="store-activate" />
          )}
        </>
      }
    >
      {!s.isActive ? (
        <InlineAlert
          tone="warning"
          message={t('admin.store.inactiveNote', {
            reason: s.deactivateReason || '—',
          })}
        />
      ) : null}
      <AdminSection title={t('admin.details')} style={styles.first}>
        <Facts
          rows={[
            [t('admin.store.owner'), s.owner ? `${s.owner.name} (${s.owner.phoneMasked})` : '—'],
            [t('admin.store.category'), s.category],
            [t('admin.store.status'), `${s.isActive ? t('admin.tabs.active') : t('admin.tabs.inactive')}, ${s.isOpen ? t('store.open') : t('store.closed')}`],
            [t('store.hours'), s.hoursLabel],
            [
              t('shop.reg.serviceRange'),
              s.serviceRadiusMetres
                ? s.effectiveRadiusMetres < s.serviceRadiusMetres
                  ? t('admin.store.rangeCapped', { range: formatRange(s.effectiveRadiusMetres), own: formatRange(s.serviceRadiusMetres) })
                  : formatRange(s.serviceRadiusMetres)
                : '—',
            ],
            [t('admin.store.products'), String(s.products)],
            [t('admin.store.sales'), `${formatCurrency(s.gmv)} (${t('admin.ordersCount', { count: s.orders })})`],
            [t('admin.store.location'), `${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)}`],
          ]}
        />
      </AdminSection>
      {s.owner ? (
        <Button title={t('admin.store.openOwner')} variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.navigate('AdminUserDetail', { id: s.owner.id })} style={styles.gapSm} />
      ) : null}
      <AdminSection title={t('admin.recentOrders')}>
        <RecentOrders orders={s.recentOrders} navigation={navigation} />
      </AdminSection>
      <ReasonSheet
        visible={deactivating}
        title={t('admin.store.deactivateTitle', { name: s.name })}
        body={t('admin.store.deactivateBody')}
        confirmLabel={t('admin.store.deactivate')}
        presets={['complaints', 'documents', 'ownerRequest']}
        busy={setStoreActive.isPending}
        onConfirm={(reason) => toggle(false, reason)}
        onClose={() => setDeactivating(false)}
        testID="deactivate"
      />
    </AdminPage>
  );
}

export function AdminUserDetailScreen({ navigation, route }) {
  const { t } = useTranslation();
  const toast = useToast();
  const q = useAdminItem('user', route.params?.id);
  const { setSuspended, resetAccess } = useAdminMutations();
  const [suspending, setSuspending] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [credentials, setCredentials] = useState(null); // one-time display after a reset
  const u = q.data;
  const back = <BackButton navigation={navigation} />;
  if (q.isLoading) return <Loading title={t('admin.person')} back={back} />;
  if (q.error || !u)
    return (
      <AdminPage title={t('admin.person')} actions={back}>
        <ErrorState error={q.error} onRetry={q.refetch} />
      </AdminPage>
    );

  const set = async (suspended, reason) => {
    try {
      await setSuspended.mutateAsync({ id: u.id, suspended, reason });
      setSuspending(false);
      toast.show(suspended ? t('admin.user.suspendedToast', { name: u.name }) : t('admin.user.reinstatedToast', { name: u.name }), suspended ? 'info' : 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const canReset = u.role === 'shopkeeper' && u.approvalStatus === 'approved' && !u.suspended;
  const doReset = async () => {
    try {
      const res = await resetAccess.mutateAsync(u.id);
      setConfirmReset(false);
      setCredentials(res.credentials);
    } catch (e) {
      setConfirmReset(false);
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <AdminPage
      title={u.name}
      subtitle={`@${u.username}`}
      actions={
        <>
          {back}
          {canReset ? <Button title={t('admin.user.resetAccess')} variant="outline" size="sm" fullWidth={false} onPress={() => setConfirmReset(true)} testID="user-reset-access" /> : null}
          {u.role !== 'admin' ? (
            u.suspended ? (
              <Button title={t('admin.user.reinstate')} size="sm" fullWidth={false} loading={setSuspended.isPending} onPress={() => set(false)} testID="user-reinstate" />
            ) : (
              <Button title={t('admin.user.suspend')} variant="outline" size="sm" fullWidth={false} onPress={() => setSuspending(true)} testID="user-suspend" />
            )
          ) : null}
        </>
      }
    >
      <CredentialsCard credentials={credentials} onDone={() => setCredentials(null)} />
      <ConfirmDialog
        visible={confirmReset}
        title={t('admin.user.resetTitle', { name: u.name })}
        message={t('admin.user.resetBody')}
        confirmLabel={t('admin.user.resetAccess')}
        loading={resetAccess.isPending}
        onConfirm={doReset}
        onCancel={() => setConfirmReset(false)}
      />
      {u.suspended ? (
        <InlineAlert
          tone="danger"
          message={t('admin.user.suspendedNote', {
            reason: u.suspendReason || '—',
          })}
        />
      ) : null}
      <AdminSection title={t('admin.details')} style={styles.first}>
        <Facts
          rows={[
            [t('admin.user.role'), t(`admin.roles.${u.role}`)],
            [t('auth.phoneLabel'), u.phoneMasked],
            [
              t('admin.user.approval'),
              t(`admin.app.status.${u.approvalStatus}`, {
                defaultValue: u.approvalStatus,
              }),
            ],
            u.role === 'customer' ? [t('admin.user.spent'), `${formatCurrency(u.spent)} (${t('admin.ordersCount', { count: u.orders })})`] : null,
            u.role === 'delivery' ? [t('rider.profile.vehicle'), u.vehicle ? `${t(`rider.vehicles.${u.vehicle.type}`)} ${u.vehicle.number || ''}` : '—'] : null,
            u.role === 'delivery' ? [t('admin.user.deliveries'), String(u.deliveries)] : null,
          ]}
        />
      </AdminSection>
      <AdminSection title={t('admin.recentOrders')}>
        <RecentOrders orders={u.recentOrders} navigation={navigation} />
      </AdminSection>
      <ReasonSheet
        visible={suspending}
        title={t('admin.user.suspendTitle', { name: u.name })}
        body={t('admin.user.suspendBody')}
        confirmLabel={t('admin.user.suspend')}
        presets={['fraud', 'abuse', 'complaints']}
        busy={setSuspended.isPending}
        onConfirm={(reason) => set(true, reason)}
        onClose={() => setSuspending(false)}
        testID="suspend"
      />
    </AdminPage>
  );
}

export function AdminOrderDetailScreen({ navigation, route }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const q = useAdminItem('order', route.params?.id);
  const { cancelOrder } = useAdminMutations();
  const [cancelling, setCancelling] = useState(false);
  const o = q.data;
  const back = <BackButton navigation={navigation} />;
  if (q.isLoading) return <Loading title={t('admin.orders')} back={back} />;
  if (q.error || !o)
    return (
      <AdminPage title={t('admin.orders')} actions={back}>
        <ErrorState error={q.error} onRetry={q.refetch} />
      </AdminPage>
    );

  return (
    <AdminPage
      title={t('orders.orderNumber', { number: o.orderNumber })}
      subtitle={`${o.store.name}, ${formatDateTime(o.placedAt, lang)}`}
      actions={
        <>
          {back}
          {o.canAdminCancel ? <Button title={t('admin.order.cancel')} variant="outline" size="sm" fullWidth={false} onPress={() => setCancelling(true)} testID="admin-cancel" /> : null}
        </>
      }
    >
      <View style={styles.statusLine}>
        <StatusBadge status={o.status} />
        <Chip label={t(`shop.fulfilment.${o.fulfilment}`)} tone="neutral" />
        <Chip label={`${o.payment?.label}: ${o.payment?.status === 'paid' ? t('track.paid') : t('track.toPay')}`} tone={o.payment?.status === 'paid' ? 'primary' : 'accent'} />
      </View>
      {o.rejectReason ? <InlineAlert tone="danger" message={t('shop.order.rejectedWith', { reason: o.rejectReason })} style={styles.gapSm} /> : null}
      {o.cancelReason ? (
        <InlineAlert tone="info" message={t(o.cancelledBy === 'admin' ? 'admin.order.cancelledByAdmin' : 'track.cancel.youCancelled', { reason: o.cancelReason })} style={styles.gapSm} />
      ) : null}

      <View style={styles.columns}>
        <View style={styles.col}>
          <AdminSection title={t('admin.order.people')}>
            <Facts
              rows={[
                [t('admin.order.customer'), `${o.customer.name} (${o.customer.phoneMasked})`],
                [t('admin.order.store'), o.store.name],
                [t('admin.order.partner'), o.delivery?.partnerName || '—'],
                [o.fulfilment === 'pickup' ? t('checkout.pickupFrom') : t('checkout.deliverTo'), o.fulfilment === 'pickup' ? o.pickup?.storeAddress : o.address ? formatAddress(o.address) : '—'],
                o.instructions ? [t('shop.order.customerNote'), o.instructions] : null,
              ]}
            />
            {o.customer?.id ? (
              <Button title={t('admin.order.openCustomer')} variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.navigate('AdminUserDetail', { id: o.customer.id })} />
            ) : null}
          </AdminSection>
          <AdminSection title={t('checkout.bill')}>
            <View style={styles.panel}>
              {o.items.map((it) => (
                <CartItemRow key={it.productId} item={it} />
              ))}
              <View style={styles.gapSm}>
                <PriceBreakdown lines={o.priceLines} total={o.total} />
              </View>
            </View>
          </AdminSection>
        </View>
        <View style={styles.col}>
          <AdminSection title={t('shop.order.timeline')}>
            <View style={styles.panel}>
              <OrderTimeline steps={buildSteps(o)} cancelled={['cancelled', 'rejected'].includes(o.status)} />
            </View>
          </AdminSection>
        </View>
      </View>

      <ReasonSheet
        visible={cancelling}
        title={t('admin.order.cancelTitle', { number: o.orderNumber })}
        body={t('admin.order.cancelBody')}
        confirmLabel={t('admin.order.cancel')}
        presets={['storeUnreachable', 'customerRequest', 'suspectedFraud']}
        busy={cancelOrder.isPending}
        onConfirm={async (reason) => {
          try {
            await cancelOrder.mutateAsync({ id: o.id, reason });
            setCancelling(false);
            toast.show(t('admin.order.cancelled'), 'info');
          } catch (e) {
            setCancelling(false);
            toast.show(errorMessage(e, t), 'error');
          }
        }}
        onClose={() => setCancelling(false)}
        testID="admin-cancel-reason"
      />
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 0 },
  flex: { flex: 1 },
  gapSm: { marginTop: spacing.sm },
  facts: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  fact: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'flex-start',
  },
  factLabel: { width: 130, paddingTop: 2 },
  list: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  statusLine: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl },
  col: { flexGrow: 1, flexBasis: 320 },
});

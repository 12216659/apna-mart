// Admin list pages: Shopkeepers (with their stores), Delivery partners, Customers. Each is a ledger with
// quiet tabs + search; the first two start on their applications tab when any are pending.
// route.params.tab opens a tab directly (dashboard cards).
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Chip, SearchBar, useToast } from '../../components/common';
import { AdminList, AdminPage, AdminRow, AdminTabs, ReasonSheet } from '../../components/admin/AdminKit';
import ApplicationRow from '../../components/admin/ApplicationRow';
import { flattenPages } from '../../hooks/useCatalog';
import useDebounce from '../../hooks/useDebounce';
import { useAdminDashboard, useAdminList, useAdminMutations } from '../../hooks/useAdmin';
import { useLanguage } from '../../context/LanguageContext';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDate, formatDateTime, formatRange } from '../../utils/format';
import { colors, spacing } from '../../theme';

function useSearch() {
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  return { text, setText, q: q || undefined };
}

/** The selected tab; a new `tab` param (from a dashboard card) wins over an earlier choice. */
function useTab(route) {
  const wanted = route?.params?.tab;
  const [tab, setTab] = useState(wanted ?? null);
  useEffect(() => {
    if (wanted) Promise.resolve().then(() => setTab(wanted));
  }, [wanted, route?.params]);
  return [tab, setTab];
}

const ACCOUNT_TONE = { active: 'primary', pending: 'accent', suspended: 'danger', rejected: 'neutral' };
/** Pending / Active / Suspended / Rejected. */
export function AccountStatus({ status }) {
  const { t } = useTranslation();
  return <Chip label={t(`admin.accountStatus.${status}`)} tone={ACCOUNT_TONE[status] || 'neutral'} />;
}

// Store application filters (the backend derives `new` = pending and never opened, `suspended` =
// approved owner account suspended since).
const STORE_APP_FILTERS = ['open', 'new', 'pending', 'under_review', 'approved', 'rejected', 'suspended'];

/** Applications of one type. Store rows open the application; partner rows decide in the row. */
function Applications({ type, status, onOpen }) {
  const { t } = useTranslation();
  const toast = useToast();
  const list = useAdminList('applications', { type, status });
  const { approve, reject } = useAdminMutations();
  const [rejecting, setRejecting] = useState(null);
  const items = flattenPages(list.data);
  return (
    <>
      <AdminList
        query={list}
        items={items}
        empty={{ icon: 'checkmark-done-outline', title: t(status === 'pending' || status === 'open' || status === 'new' ? 'admin.app.noneWaiting' : 'admin.app.noneDecided') }}
        renderRow={(app) => (
          <ApplicationRow
            app={app}
            busy={approve.isPending && approve.variables === app.id}
            onApprove={async () => {
              try {
                await approve.mutateAsync(app.id);
                toast.show(t(type === 'store' ? 'admin.app.approvedStore' : 'admin.app.approvedPartner', { name: type === 'store' ? app.store.name : app.applicant.name }), 'success');
              } catch (e) {
                toast.show(errorMessage(e, t), 'error');
              }
            }}
            onReject={() => setRejecting(app)}
            onOpen={() => onOpen?.(app)}
          />
        )}
      />
      <ReasonSheet
        visible={Boolean(rejecting)}
        title={t('admin.app.rejectTitle')}
        body={t('admin.app.rejectBody')}
        confirmLabel={t('admin.app.reject')}
        presets={type === 'store' ? ['outsideArea', 'incompleteDetails', 'duplicate'] : ['incompleteDetails', 'vehicleNotValid', 'duplicate']}
        busy={reject.isPending}
        onConfirm={async (reason) => {
          try {
            await reject.mutateAsync({ id: rejecting.id, reason });
            toast.show(t('admin.app.rejected'), 'info');
            setRejecting(null);
          } catch (e) {
            toast.show(errorMessage(e, t), 'error');
          }
        }}
        onClose={() => setRejecting(null)}
      />
    </>
  );
}

/** Service-range change requests from shopkeepers: approve applies the new range at once. */
function RangeRequests() {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const list = useAdminList('rangeRequests', { status });
  const { approveRange, rejectRange } = useAdminMutations();
  const [rejecting, setRejecting] = useState(null);
  const items = flattenPages(list.data);
  return (
    <>
      <View style={styles.filters}>
        {['pending', 'approved', 'rejected', 'all'].map((f) => (
          <Chip key={f} label={t(`admin.range.filter.${f}`)} selected={status === f} onPress={() => setStatus(f)} testID={`range-filter-${f}`} />
        ))}
      </View>
      <AdminList
        query={list}
        items={items}
        empty={{ icon: 'resize-outline', title: t('admin.range.none') }}
        renderRow={(r) => (
          <AdminRow
            title={r.store.name}
            waiting={r.status === 'pending'}
            subtitle={[
              t('admin.range.change', { from: formatRange(r.fromMetres), to: formatRange(r.requestedMetres) }),
              r.reason ? `“${r.reason}”` : null,
              r.owner?.name,
              formatDateTime(r.requestedAt, lang),
              r.decisionReason ? t('admin.range.rejectedWith', { reason: r.decisionReason }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            pill={r.status !== 'pending' ? <Chip label={t(`admin.range.filter.${r.status}`, { defaultValue: r.status })} tone={r.status === 'approved' ? 'primary' : 'neutral'} /> : null}
            right={
              r.status === 'pending' ? (
                <View style={styles.rowActions}>
                  <Button title={t('admin.app.reject')} size="sm" variant="ghost" fullWidth={false} onPress={() => setRejecting(r)} testID={`range-reject-${r.id}`} />
                  <Button
                    title={t('admin.range.approve')}
                    size="sm"
                    fullWidth={false}
                    loading={approveRange.isPending && approveRange.variables === r.id}
                    onPress={async () => {
                      try {
                        await approveRange.mutateAsync(r.id);
                        toast.show(t('admin.range.approved', { name: r.store.name, range: formatRange(r.requestedMetres) }), 'success');
                      } catch (e) {
                        toast.show(errorMessage(e, t), 'error');
                      }
                    }}
                    testID={`range-approve-${r.id}`}
                  />
                </View>
              ) : null
            }
            testID={`range-${r.id}`}
          />
        )}
      />
      {status === 'pending' && items.length ? (
        <AppText variant="caption" color={colors.textSecondary} style={styles.note}>
          {t('admin.range.note')}
        </AppText>
      ) : null}
      <ReasonSheet
        visible={Boolean(rejecting)}
        title={t('admin.range.rejectTitle')}
        body={t('admin.range.rejectBody')}
        confirmLabel={t('admin.app.reject')}
        busy={rejectRange.isPending}
        onConfirm={async (reason) => {
          try {
            await rejectRange.mutateAsync({ id: rejecting.id, reason });
            toast.show(t('admin.range.rejected'), 'info');
            setRejecting(null);
          } catch (e) {
            toast.show(errorMessage(e, t), 'error');
          }
        }}
        onClose={() => setRejecting(null)}
        testID="range-reject-reason"
      />
    </>
  );
}

/** Shopkeeper accounts with the state of their store. */
function Shopkeepers({ status, navigation }) {
  const { t } = useTranslation();
  const s = useSearch();
  const list = useAdminList('shopkeepers', { status, q: s.q });
  return (
    <>
      <View style={styles.search}>
        <SearchBar value={s.text} onChangeText={s.setText} placeholder={t('admin.searchShopkeepers')} testID="admin-shopkeeper-search" />
      </View>
      <AdminList
        query={list}
        items={flattenPages(list.data)}
        empty={{ icon: 'person-outline', title: t('admin.empty.shopkeepers') }}
        renderRow={(p) => (
          <AdminRow
            title={p.name}
            subtitle={[p.store?.name, `@${p.username}`, p.phoneMasked].filter(Boolean).join(' · ')}
            pill={<AccountStatus status={p.status} />}
            meta={p.store ? [formatRange(p.store.effectiveRadiusMetres), t('admin.cat.products', { count: p.store.products })].join(' · ') : null}
            onPress={() => navigation.navigate('AdminUserDetail', { id: p.id })}
            testID={`shopkeeper-${p.id}`}
          />
        )}
      />
    </>
  );
}

function Stores({ navigation }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('all');
  const s = useSearch();
  const list = useAdminList('stores', { status: filter === 'all' ? undefined : filter, q: s.q });
  return (
    <>
      <View style={styles.filters}>
        {['all', 'active', 'inactive'].map((f) => (
          <Chip key={f} label={t(`admin.store.filter.${f}`)} selected={filter === f} onPress={() => setFilter(f)} testID={`store-filter-${f}`} />
        ))}
      </View>
      <View style={styles.search}>
        <SearchBar value={s.text} onChangeText={s.setText} placeholder={t('admin.searchStores')} testID="admin-store-search" />
      </View>
      <AdminList
        query={list}
        items={flattenPages(list.data)}
        empty={{ icon: 'storefront-outline', title: t('admin.empty.stores') }}
        renderRow={(st) => (
          <AdminRow
            title={st.name}
            subtitle={[st.owner?.name, st.category, st.address].filter(Boolean).join(', ')}
            pill={<Chip label={!st.isLive ? t('admin.store.hiddenStore') : st.isOpen ? t('store.open') : t('store.closed')} tone={!st.isLive ? 'danger' : st.isOpen ? 'primary' : 'neutral'} />}
            meta={[st.effectiveRadiusMetres ? formatRange(st.effectiveRadiusMetres) : null, t('admin.ordersCount', { count: st.orders })].filter(Boolean).join(' · ')}
            onPress={() => navigation.navigate('AdminStoreDetail', { id: st.id })}
            testID={`store-${st.id}`}
          />
        )}
      />
    </>
  );
}

export function AdminStoresScreen({ navigation, route }) {
  const { t } = useTranslation();
  const dash = useAdminDashboard();
  const pending = dash.data?.pending?.stores ?? 0;
  const rangePending = dash.data?.pending?.rangeRequests ?? 0;
  const [tab, setTab] = useTab(route);
  const current = tab ?? (pending ? 'applications' : rangePending ? 'range' : 'active');
  const [appFilter, setAppFilter] = useState('open');
  return (
    <AdminPage title={t('admin.shopkeepers')} subtitle={t('admin.storesHint')} refreshing={dash.isRefetching} onRefresh={dash.refetch}>
      <AdminTabs
        value={current}
        onChange={setTab}
        tabs={[
          { key: 'applications', label: t('admin.tabs.applications'), badge: pending || null },
          { key: 'active', label: t('admin.tabs.active') },
          { key: 'suspended', label: t('admin.tabs.suspended') },
          { key: 'stores', label: t('admin.stores') },
          { key: 'range', label: t('admin.tabs.rangeRequests'), badge: rangePending || null },
        ]}
      />
      {current === 'range' ? (
        <RangeRequests />
      ) : current === 'applications' ? (
        <>
          <View style={styles.filters}>
            {STORE_APP_FILTERS.map((f) => (
              <Chip key={f} label={t(`admin.app.filter.${f}`)} selected={appFilter === f} onPress={() => setAppFilter(f)} testID={`app-filter-${f}`} />
            ))}
          </View>
          <Applications type="store" status={appFilter} onOpen={(app) => navigation.navigate('AdminApplicationDetail', { id: app.id })} />
        </>
      ) : current === 'stores' ? (
        <Stores navigation={navigation} />
      ) : (
        <Shopkeepers key={current} status={current} navigation={navigation} />
      )}
    </AdminPage>
  );
}

const DELIVERY_TONE = { available: 'primary', delivering: 'accent', offline: 'neutral', not_eligible: 'danger' };

export function AdminPartnersScreen({ navigation, route }) {
  const { t } = useTranslation();
  const dash = useAdminDashboard();
  const pending = dash.data?.pending?.partners ?? 0;
  const [tab, setTab] = useTab(route);
  const current = tab ?? (pending ? 'applications' : 'active');
  const s = useSearch();
  const list = useAdminList('partners', { status: ['suspended', 'rejected'].includes(current) ? current : 'active', q: s.q });
  const items = flattenPages(list.data);
  return (
    <AdminPage title={t('admin.delivery')} subtitle={t('admin.partnersHint')}>
      <AdminTabs
        value={current}
        onChange={setTab}
        tabs={[
          { key: 'applications', label: t('admin.tabs.applications'), badge: pending || null },
          { key: 'active', label: t('admin.tabs.active') },
          { key: 'suspended', label: t('admin.tabs.suspended') },
          { key: 'rejected', label: t('admin.tabs.rejected') },
          { key: 'decided', label: t('admin.tabs.decided') },
        ]}
      />
      {current === 'applications' || current === 'decided' ? (
        <Applications type="partner" status={current === 'applications' ? 'pending' : undefined} />
      ) : (
        <>
          <View style={styles.search}>
            <SearchBar value={s.text} onChangeText={s.setText} placeholder={t('admin.searchPeople')} testID="admin-partner-search" />
          </View>
          <AdminList
            query={list}
            items={items}
            empty={{ icon: 'bicycle-outline', title: t('admin.empty.partners') }}
            renderRow={(p) => (
              <AdminRow
                title={p.name}
                subtitle={[`@${p.username}`, p.phoneMasked, p.vehicle ? `${t(`rider.vehicles.${p.vehicle.type}`)} ${p.vehicle.number || ''}`.trim() : null].filter(Boolean).join(' · ')}
                pill={p.status === 'active' ? <Chip label={t(`admin.deliveryState.${p.deliveryState}`)} tone={DELIVERY_TONE[p.deliveryState]} /> : <AccountStatus status={p.status} />}
                meta={t('admin.deliveriesCount', { count: p.deliveries })}
                onPress={() => navigation.navigate('AdminUserDetail', { id: p.id })}
                testID={`partner-${p.id}`}
              />
            )}
          />
        </>
      )}
    </AdminPage>
  );
}

export function AdminCustomersScreen({ navigation }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const [tab, setTab] = useState('all');
  const s = useSearch();
  const list = useAdminList('customers', { status: tab === 'all' ? undefined : tab, q: s.q, sort: 'newest' });
  const items = flattenPages(list.data);
  return (
    <AdminPage title={t('admin.customers')} subtitle={t('admin.customersHint')}>
      <AdminTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'all', label: t('admin.tabs.all') },
          { key: 'active', label: t('admin.tabs.active') },
          { key: 'suspended', label: t('admin.tabs.suspended') },
        ]}
      />
      <View style={styles.search}>
        <SearchBar value={s.text} onChangeText={s.setText} placeholder={t('admin.searchPeople')} testID="admin-customer-search" />
      </View>
      <AdminList
        query={list}
        items={items}
        empty={{ icon: 'people-outline', title: t('admin.empty.customers') }}
        renderRow={(c) => (
          <AdminRow
            title={c.name}
            subtitle={[`@${c.username}`, c.phoneMasked, t('admin.user.joined', { date: formatDate(c.createdAt, lang) })].join(' · ')}
            pill={c.status === 'active' ? null : <AccountStatus status={c.status} />}
            meta={`${t('admin.ordersCount', { count: c.orders })} · ${t('admin.spentCompleted', { amount: formatCurrency(c.spent) })}`}
            onPress={() => navigation.navigate('AdminUserDetail', { id: c.id })}
            testID={`customer-${c.id}`}
          />
        )}
      />
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  search: { marginBottom: spacing.md, maxWidth: 520 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  rowActions: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  note: { marginTop: spacing.md },
});

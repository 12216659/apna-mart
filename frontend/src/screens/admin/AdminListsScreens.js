// Admin list pages (F10): Stores, Delivery partners, Customers, Orders. Each is a ledger with
// quiet tabs + search; Stores and Partners start on their applications tab when any are pending.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Chip, SearchBar, useToast } from '../../components/common';
import { AdminList, AdminPage, AdminRow, AdminTabs, ReasonSheet } from '../../components/admin/AdminKit';
import ApplicationRow from '../../components/admin/ApplicationRow';
import StatusBadge from '../../components/order/StatusBadge';
import { flattenPages } from '../../hooks/useCatalog';
import useDebounce from '../../hooks/useDebounce';
import { useAdminDashboard, useAdminList, useAdminMutations } from '../../hooks/useAdmin';
import { useLanguage } from '../../context/LanguageContext';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { spacing } from '../../theme';

function useSearch() {
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  return { text, setText, q: q || undefined };
}

/** Pending/decided applications of one type, with approve / reject in each row. */
function Applications({ type, status }) {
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
        empty={{ icon: 'checkmark-done-outline', title: t(status === 'pending' ? 'admin.app.noneWaiting' : 'admin.app.noneDecided') }}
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

export function AdminStoresScreen({ navigation }) {
  const { t } = useTranslation();
  const dash = useAdminDashboard();
  const pending = dash.data?.pending?.stores ?? 0;
  const [tab, setTab] = useState(null);
  const current = tab ?? (pending ? 'applications' : 'active');
  const s = useSearch();
  const list = useAdminList('stores', { status: current === 'inactive' ? 'inactive' : 'active', q: s.q });
  const items = flattenPages(list.data);
  return (
    <AdminPage title={t('admin.stores')} subtitle={t('admin.storesHint')}>
      <AdminTabs
        value={current}
        onChange={setTab}
        tabs={[
          { key: 'applications', label: t('admin.tabs.applications'), badge: pending || null },
          { key: 'active', label: t('admin.tabs.active') },
          { key: 'inactive', label: t('admin.tabs.inactive') },
          { key: 'decided', label: t('admin.tabs.decided') },
        ]}
      />
      {current === 'applications' || current === 'decided' ? (
        <Applications type="store" status={current === 'applications' ? 'pending' : undefined} />
      ) : (
        <>
          <View style={styles.search}>
            <SearchBar value={s.text} onChangeText={s.setText} placeholder={t('admin.searchStores')} testID="admin-store-search" />
          </View>
          <AdminList
            query={list}
            items={items}
            empty={{ icon: 'storefront-outline', title: t('admin.empty.stores') }}
            renderRow={(st) => (
              <AdminRow
                title={st.name}
                subtitle={[st.owner?.name, st.category, st.address].filter(Boolean).join(', ')}
                pill={<Chip label={st.isOpen ? t('store.open') : t('store.closed')} tone={st.isOpen ? 'primary' : 'neutral'} />}
                meta={t('admin.ordersCount', { count: st.orders })}
                onPress={() => navigation.navigate('AdminStoreDetail', { id: st.id })}
                testID={`store-${st.id}`}
              />
            )}
          />
        </>
      )}
    </AdminPage>
  );
}

export function AdminPartnersScreen({ navigation }) {
  const { t } = useTranslation();
  const dash = useAdminDashboard();
  const pending = dash.data?.pending?.partners ?? 0;
  const [tab, setTab] = useState(null);
  const current = tab ?? (pending ? 'applications' : 'active');
  const s = useSearch();
  const list = useAdminList('partners', { status: current === 'suspended' ? 'suspended' : 'active', q: s.q });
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
          { key: 'decided', label: t('admin.tabs.decided') },
        ]}
      />
      {current === 'applications' || current === 'decided' ? (
        <Applications type="partner" status={current === 'applications' ? 'pending' : undefined} />
      ) : (
        <>
          <View style={styles.search}>
            <SearchBar value={s.text} onChangeText={s.setText} placeholder={t('admin.searchPeople')} />
          </View>
          <AdminList
            query={list}
            items={items}
            empty={{ icon: 'bicycle-outline', title: t('admin.empty.partners') }}
            renderRow={(p) => (
              <AdminRow
                title={p.name}
                subtitle={[p.phoneMasked, p.vehicle ? `${t(`rider.vehicles.${p.vehicle.type}`)} ${p.vehicle.number || ''}`.trim() : null].filter(Boolean).join(', ')}
                pill={p.suspended ? <Chip label={t('admin.suspended')} tone="danger" /> : <Chip label={p.online ? t('admin.online') : t('admin.offline')} tone={p.online ? 'primary' : 'neutral'} />}
                meta={t('admin.deliveriesCount', { count: p.deliveries })}
                onPress={() => navigation.navigate('AdminUserDetail', { id: p.id })}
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
  const [tab, setTab] = useState('active');
  const s = useSearch();
  const list = useAdminList('customers', { status: tab, q: s.q });
  const items = flattenPages(list.data);
  return (
    <AdminPage title={t('admin.customers')}>
      <AdminTabs
        value={tab}
        onChange={setTab}
        tabs={[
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
            subtitle={[`@${c.username}`, c.phoneMasked].join(', ')}
            pill={c.suspended ? <Chip label={t('admin.suspended')} tone="danger" /> : null}
            meta={formatCurrency(c.spent)}
            onPress={() => navigation.navigate('AdminUserDetail', { id: c.id })}
            testID={`customer-${c.id}`}
          />
        )}
      />
    </AdminPage>
  );
}

export function AdminOrdersScreen({ navigation }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const [tab, setTab] = useState('active');
  const s = useSearch();
  const list = useAdminList('orders', { status: tab === 'all' ? undefined : tab, q: s.q });
  const items = flattenPages(list.data);
  return (
    <AdminPage title={t('admin.orders')}>
      <AdminTabs
        value={tab}
        onChange={setTab}
        tabs={['active', 'completed', 'cancelled', 'all'].map((k) => ({ key: k, label: t(`admin.tabs.${k}`) }))}
      />
      <View style={styles.search}>
        <SearchBar value={s.text} onChangeText={s.setText} placeholder={t('admin.searchOrders')} testID="admin-order-search" />
      </View>
      <AdminList
        query={list}
        items={items}
        empty={{ icon: 'receipt-outline', title: t('admin.empty.orders') }}
        renderRow={(o) => (
          <AdminRow
            title={`#${o.orderNumber}  ${o.storeName}`}
            subtitle={t('admin.orderLine', { customer: o.customerName, time: formatDateTime(o.placedAt, lang), how: t(`shop.fulfilment.${o.fulfilment}`) })}
            pill={<StatusBadge status={o.status} />}
            meta={formatCurrency(o.total)}
            onPress={() => navigation.navigate('AdminOrderDetail', { id: o.id })}
            testID={`order-${o.id}`}
          />
        )}
      />
    </AdminPage>
  );
}

const styles = StyleSheet.create({ search: { marginBottom: spacing.md, maxWidth: 520 } });

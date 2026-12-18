// Admin: one store application. Everything the applicant submitted (unmasked contact details are
// only on this page), the request-for-information history, and the decisions:
// Start review · Request more information · Reject (reason) · Approve (admin allocates the username;
// the backend creates the account + store and issues a temporary password, shown here once).
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { AppText, BottomSheet, Button, Chip, EmptyState, ErrorState, InlineAlert, Input, useToast } from '../../components/common';
import { AdminPage, AdminSection, ReasonSheet } from '../../components/admin/AdminKit';
import CredentialsCard from '../../components/admin/CredentialsCard';
import { BackButton, Facts, Loading } from './AdminDetailScreens';
import { useAdminItem, useAdminMutations } from '../../hooks/useAdmin';
import useDebounce from '../../hooks/useDebounce';
import { useLanguage } from '../../context/LanguageContext';
import * as admin from '../../services/adminService';
import { errorMessage } from '../../utils/errorMessage';
import { formatDateTime, formatRange } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

const OPEN = ['pending', 'under_review'];
const STATUS_TONE = { pending: 'accent', under_review: 'info', approved: 'primary', rejected: 'danger', suspended: 'danger' };

/** A starting suggestion only (e.g. "Sri Lakshmi Kirana" → "srilakshmikirana"); the admin decides. */
export function suggestUsername(storeName = '') {
  const base = storeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .replace(/^[^a-z]+/, '');
  return (base || 'store').slice(0, 20);
}

function ApproveSheet({ visible, app, busy, onConfirm, onClose }) {
  const { t } = useTranslation();
  const [username, setUsername] = useState(() => suggestUsername(app?.store?.name));
  const [serverError, setServerError] = useState('');
  const q = useDebounce(username.trim(), 350);
  const check = useQuery({
    queryKey: ['admin', 'username', q, app?.applicant?.id],
    queryFn: ({ signal }) => admin.checkUsername(q, { exceptUserId: app?.applicant?.id || undefined, signal }),
    enabled: visible && q.length >= 3,
  });
  const ready = check.data?.available && check.data.username === username.trim();
  const hint = q.length < 3 ? t('admin.app.usernameRule') : check.isFetching ? t('admin.app.usernameChecking') : check.data?.available ? t('admin.app.usernameFree') : check.data?.reason || '';
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t('admin.app.approveTitle', { name: app?.store?.name ?? '' })}
      footer={
        <Button
          title={t('admin.app.approveAndSend')}
          disabled={!ready}
          loading={busy}
          onPress={async () => {
            setServerError('');
            const e = await onConfirm(username.trim());
            if (e) setServerError(e);
          }}
          testID="approve-confirm"
        />
      }
    >
      <AppText variant="bodySm" color={colors.textSecondary}>
        {t('admin.app.approveBody')}
      </AppText>
      <Input
        label={t('admin.app.username')}
        value={username}
        onChangeText={(x) => setUsername(x.toLowerCase().replace(/\s/g, ''))}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={20}
        leftIcon="at-outline"
        hint={check.data?.available === false || serverError ? undefined : hint}
        error={serverError || (check.data?.available === false && check.data.username === username.trim() ? hint : undefined)}
        style={styles.gap}
        testID="approve-username"
      />
    </BottomSheet>
  );
}

function InfoSheet({ visible, busy, onConfirm, onClose }) {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t('admin.app.requestInfoTitle')}
      footer={<Button title={t('admin.app.sendRequest')} disabled={message.trim().length < 5} loading={busy} onPress={() => onConfirm(message.trim())} testID="info-confirm" />}
    >
      <AppText variant="bodySm" color={colors.textSecondary}>
        {t('admin.app.requestInfoBody')}
      </AppText>
      <Input value={message} onChangeText={setMessage} placeholder={t('admin.app.requestInfoPlaceholder')} multiline maxLength={500} style={styles.gap} testID="info-text" />
    </BottomSheet>
  );
}

export default function AdminApplicationScreen({ navigation, route }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const q = useAdminItem('application', route.params?.id);
  const { approve, reject, startReview, requestInfo } = useAdminMutations();
  const [sheet, setSheet] = useState(null); // 'approve' | 'reject' | 'info'
  const [credentials, setCredentials] = useState(null);
  const a = q.data;
  const back = <BackButton navigation={navigation} />;
  if (q.isLoading) return <Loading title={t('admin.app.title')} back={back} />;
  if (q.error || !a)
    return (
      <AdminPage detail title={t('admin.app.title')} actions={back}>
        {q.error?.code === 'NOT_FOUND' ? <EmptyState icon="document-text-outline" title={t('admin.app.notFound')} body="" /> : <ErrorState error={q.error} onRetry={q.refetch} />}
      </AdminPage>
    );

  const open = OPEN.includes(a.status);
  const run = async (fn, okMsg, tone = 'success') => {
    try {
      const res = await fn();
      setSheet(null);
      if (okMsg) toast.show(okMsg, tone);
      return res;
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
      return null;
    }
  };

  const onApprove = async (username) => {
    try {
      const res = await approve.mutateAsync({ id: a.id, username });
      setSheet(null);
      setCredentials(res.credentials);
      toast.show(t('admin.app.approvedStore', { name: a.store.name }), 'success');
      return null;
    } catch (e) {
      return e?.fieldErrors?.username || errorMessage(e, t);
    }
  };

  const mapUrl = `https://www.openstreetmap.org/?mlat=${a.store.latitude}&mlon=${a.store.longitude}#map=18/${a.store.latitude}/${a.store.longitude}`;

  return (
    <AdminPage detail
      title={a.store.name}
      subtitle={t('admin.app.subtitle', { ref: a.reference, time: a.submittedAt ? formatDateTime(a.submittedAt, lang) : '—' })}
      actions={
        <>
          {back}
          {a.status === 'pending' ? (
            <Button title={t('admin.app.startReview')} variant="outline" size="sm" fullWidth={false} loading={startReview.isPending} onPress={() => run(() => startReview.mutateAsync(a.id), t('admin.app.reviewStarted'), 'info')} testID="app-review" />
          ) : null}
          {open ? (
            <>
              <Button title={t('admin.app.requestInfo')} variant="outline" size="sm" fullWidth={false} onPress={() => setSheet('info')} testID="app-request-info" />
              <Button title={t('admin.app.reject')} variant="outline" size="sm" fullWidth={false} onPress={() => setSheet('reject')} testID="app-reject" />
              <Button title={t('admin.app.approve')} size="sm" fullWidth={false} onPress={() => setSheet('approve')} testID="app-approve" />
            </>
          ) : null}
        </>
      }
    >
      <CredentialsCard credentials={credentials} onDone={() => setCredentials(null)} />
      <View style={styles.statusLine}>
        <Chip label={t(`admin.app.status.${a.status}`)} tone={STATUS_TONE[a.status] || 'neutral'} testID="app-status" />
        {a.awaitingApplicant ? <Chip label={t('admin.app.awaitingApplicant')} tone="info" /> : null}
      </View>
      {a.status === 'rejected' && a.reason ? <InlineAlert message={t('admin.app.reason', { reason: a.reason })} style={styles.gap} /> : null}

      <AdminSection title={t('admin.app.applicant')}>
        <Facts
          rows={[
            [t('auth.fullNameLabel'), a.applicant.name],
            [t('auth.phoneLabel'), a.applicant.phone],
            [t('shop.reg.email'), a.applicant.email || '—'],
            a.account ? [t('admin.app.username'), `@${a.account.username}${a.account.mustChangePassword ? ` · ${t('admin.app.tempPasswordPending')}` : ''}`] : null,
          ]}
        />
      </AdminSection>

      <AdminSection title={t('admin.app.store')}>
        <Facts
          rows={[
            [t('shop.reg.storeName'), a.store.name],
            [t('admin.store.category'), a.store.categoryLabel],
            // Applications sent before the address was split into lines have only `address`.
            ...(a.store.addressLine1
              ? [
                  [t('shop.reg.addressLine1'), a.store.addressLine1],
                  [t('shop.reg.addressLine2'), a.store.addressLine2 || '—'],
                  [t('shop.reg.area'), a.store.area || '—'],
                ]
              : [[t('shop.reg.storeAddress'), a.store.address]]),
            [t('shop.reg.city'), a.store.city || '—'],
            [t('shop.reg.state'), a.store.state || '—'],
            [t('shop.reg.pincode'), a.store.pincode || '—'],
            [t('admin.store.location'), `${a.store.latitude.toFixed(5)}, ${a.store.longitude.toFixed(5)}`],
            [t('shop.reg.serviceRange'), a.store.serviceRadiusMetres ? formatRange(a.store.serviceRadiusMetres) : '—'],
          ]}
        />
        <Button title={t('admin.app.openMap')} icon="map-outline" variant="ghost" size="sm" fullWidth={false} onPress={() => Linking.openURL(mapUrl)} style={styles.gapSm} />
      </AdminSection>

      <AdminSection title={t('admin.app.business')}>
        <Facts
          rows={[
            ['GSTIN', a.business?.gstin || '—'],
            [t('admin.app.fssai'), a.business?.fssai || '—'],
            [t('admin.app.documents'), a.documents?.length ? a.documents.map((d) => d.name).join(', ') : t('admin.app.noDocuments')],
          ]}
        />
      </AdminSection>

      {a.infoRequests?.length ? (
        <AdminSection title={t('admin.app.history')}>
          <View style={styles.panel}>
            {a.infoRequests.map((r) => (
              <View key={r.id} style={styles.historyItem}>
                <AppText variant="caption" color={colors.textSecondary}>
                  {t('admin.app.askedAt', { time: formatDateTime(r.requestedAt, lang) })}
                </AppText>
                <AppText variant="bodyMedium">{r.message}</AppText>
                <AppText variant="bodySm" color={r.response ? colors.textPrimary : colors.textMuted} style={styles.gapXs}>
                  {r.response ? t('admin.app.replied', { text: r.response, time: formatDateTime(r.respondedAt, lang) }) : t('admin.app.noReplyYet')}
                </AppText>
              </View>
            ))}
          </View>
        </AdminSection>
      ) : null}

      {a.account ? (
        <View style={styles.links}>
          <Button title={t('admin.store.openOwner')} variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.navigate('AdminUserDetail', { id: a.account.id })} />
          {a.storeId ? <Button title={t('admin.app.openStore')} variant="ghost" size="sm" fullWidth={false} onPress={() => navigation.navigate('AdminStoreDetail', { id: a.storeId })} /> : null}
        </View>
      ) : null}

      {sheet === 'approve' ? <ApproveSheet visible app={a} busy={approve.isPending} onConfirm={onApprove} onClose={() => setSheet(null)} /> : null}
      <InfoSheet visible={sheet === 'info'} busy={requestInfo.isPending} onConfirm={(message) => run(() => requestInfo.mutateAsync({ id: a.id, message }), t('admin.app.infoRequestedToast'), 'info')} onClose={() => setSheet(null)} />
      <ReasonSheet
        visible={sheet === 'reject'}
        title={t('admin.app.rejectTitle')}
        body={t('admin.app.rejectBody')}
        confirmLabel={t('admin.app.reject')}
        presets={['outsideArea', 'incompleteDetails', 'duplicate']}
        busy={reject.isPending}
        onConfirm={(reason) => run(() => reject.mutateAsync({ id: a.id, reason }), t('admin.app.rejected'), 'info')}
        onClose={() => setSheet(null)}
      />
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: spacing.md },
  gapSm: { marginTop: spacing.sm },
  gapXs: { marginTop: 2 },
  statusLine: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  panel: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: spacing.md },
  historyItem: { gap: 2 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
});

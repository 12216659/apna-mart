// Store application status for applicants (not signed in – they have no login until approved).
// Reading it needs an OTP on the applicant's number; the backend then returns a short-lived status
// token that only lives in AuthContext memory. Shows: PENDING / UNDER REVIEW (+ admin's request for
// more information and a reply box) / APPROVED (log in with the SMS details) / REJECTED / SUSPENDED.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, AuthLayout, Button, Card, Chip, EmptyState, FormField, InlineAlert, Input, useToast } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import * as shopService from '../../services/shopService';
import { applicationLookupSchema } from '../../validation/authSchemas';
import { sanitizePhoneInput, toE164 } from '../../utils/phone';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { formatDateTime, formatRange } from '../../utils/format';
import { colors, spacing } from '../../theme';

const TONE = { pending: 'accent', under_review: 'info', approved: 'primary', rejected: 'danger', suspended: 'danger' };

function Lookup({ navigation }) {
  const { t } = useTranslation();
  const { setPendingVerification } = useAuth();
  const [formError, setFormError] = useState('');
  const { control, handleSubmit, setError, formState } = useForm({ resolver: zodResolver(applicationLookupSchema), defaultValues: { phone: '' }, mode: 'onTouched' });
  const onSubmit = handleSubmit(async ({ phone }) => {
    setFormError('');
    try {
      const otp = await shopService.lookupApplicationStatus(toE164(phone));
      setPendingVerification(otp, 'application_status');
      navigation.navigate('OtpVerify');
    } catch (e) {
      if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });
  return (
    <AuthLayout title={t('shop.app.statusTitle')} subtitle={t('shop.app.lookupSubtitle')}>
      <InlineAlert message={formError} />
      <FormField control={control} name="phone" label={t('auth.phoneLabel')} placeholder={t('auth.phonePlaceholder')} prefix="+91" keyboardType="phone-pad" transform={sanitizePhoneInput} onSubmitEditing={onSubmit} testID="appstatus-phone" />
      <Button title={t('shop.app.sendCode')} onPress={onSubmit} loading={formState.isSubmitting} testID="appstatus-send" />
    </AuthLayout>
  );
}

function Fact({ label, value }) {
  if (!value) return null;
  return (
    <View style={styles.fact}>
      <AppText variant="caption" color={colors.textSecondary}>
        {label}
      </AppText>
      <AppText variant="bodyMedium" style={styles.factValue}>
        {value}
      </AppText>
    </View>
  );
}

export default function ShopApplicationStatusScreen({ navigation, route }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const { applicationAccess, setApplicationAccess } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [reply, setReply] = useState('');
  const [replyError, setReplyError] = useState('');
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState('');

  if (!applicationAccess) return <Lookup navigation={navigation} />;
  const app = applicationAccess.application;

  const expired = (e) => {
    if (e?.code === 'STATUS_TOKEN_EXPIRED') {
      setApplicationAccess(null);
      toast.show(t('shop.app.verifyAgain'), 'info');
      return true;
    }
    return false;
  };

  const refresh = async () => {
    setRefreshing(true);
    setNote('');
    try {
      const next = await shopService.getApplicationStatus(applicationAccess.statusToken);
      setApplicationAccess({ ...applicationAccess, application: next });
    } catch (e) {
      if (!expired(e)) setNote(errorMessage(e, t));
    } finally {
      setRefreshing(false);
    }
  };

  const sendReply = async () => {
    const text = reply.trim();
    if (text.length < 3) {
      setReplyError(t('shop.app.replyTooShort'));
      return;
    }
    setSending(true);
    setReplyError('');
    try {
      const next = await shopService.respondToInfoRequest(applicationAccess.statusToken, text);
      setApplicationAccess({ ...applicationAccess, application: next });
      setReply('');
      toast.show(t('shop.app.replySent'), 'success');
    } catch (e) {
      if (!expired(e)) setReplyError(e?.fieldErrors?.message || errorMessage(e, t));
    } finally {
      setSending(false);
    }
  };

  const done = () => {
    setApplicationAccess(null);
    navigation.reset({ index: 0, routes: [{ name: 'Landing' }] });
  };

  if (!app) {
    return (
      <AuthLayout title={t('shop.app.statusTitle')}>
        <EmptyState icon="document-text-outline" title={t('shop.app.noneFound')} body={t('shop.app.noneFoundBody')} actionLabel={t('shop.reg.title')} onAction={() => navigation.replace('ShopkeeperRegister')} />
        <Button title={t('common.back')} variant="ghost" onPress={done} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('shop.app.statusTitle')} subtitle={app.store.name}>
      {route.params?.justSubmitted ? <InlineAlert tone="success" message={t('shop.app.submitted')} style={styles.gap} /> : null}
      <InlineAlert message={note} />

      <Card style={styles.gap}>
        <View style={styles.head}>
          <AppText variant="h3" style={styles.flex}>
            {t('shop.app.yourApplication')}
          </AppText>
          <Chip label={t(`shop.app.status.${app.status}`)} tone={TONE[app.status] || 'neutral'} testID="appstatus-chip" />
        </View>
        <AppText variant="body" color={colors.textSecondary} style={styles.explain}>
          {t(`shop.app.explain.${app.status}`)}
        </AppText>
        <Fact label={t('shop.app.reference')} value={app.reference} />
        <Fact label={t('shop.app.submittedOn')} value={app.submittedAt ? formatDateTime(app.submittedAt, lang) : null} />
        <Fact label={t('shop.reg.storeAddress')} value={[app.store.address, app.store.city].filter(Boolean).join(', ')} />
        <Fact label={t('shop.reg.serviceRange')} value={app.store.serviceRadiusMetres ? formatRange(app.store.serviceRadiusMetres) : null} />
        <Fact label={t('shop.app.mobile')} value={app.applicant.phoneMasked} />
      </Card>

      {app.status === 'rejected' && app.rejectionReason ? <InlineAlert tone="danger" message={t('shop.app.rejectedReason', { reason: app.rejectionReason })} style={styles.gap} /> : null}

      {app.infoRequest ? (
        <Card style={styles.gap} testID="appstatus-info-request">
          <AppText variant="h3">{t('shop.app.infoRequested')}</AppText>
          <AppText variant="body" style={styles.explain}>
            {app.infoRequest.message}
          </AppText>
          <Input label={t('shop.app.yourReply')} value={reply} onChangeText={setReply} multiline maxLength={1000} error={replyError || undefined} testID="appstatus-reply" />
          <Button title={t('shop.app.sendReply')} onPress={sendReply} loading={sending} testID="appstatus-send-reply" />
        </Card>
      ) : null}

      {app.status === 'approved' ? (
        <Card style={styles.gap}>
          <AppText variant="h3">{t('shop.app.loginReady')}</AppText>
          <AppText variant="body" color={colors.textSecondary} style={styles.explain}>
            {t('shop.app.loginReadyBody', { phone: app.applicant.phoneMasked })}
          </AppText>
          <Fact label={t('shop.app.username')} value={app.username} />
          <Button title={t('auth.login')} onPress={() => navigation.reset({ index: 1, routes: [{ name: 'Landing' }, { name: 'Login' }] })} testID="appstatus-login" />
        </Card>
      ) : null}

      <View style={styles.actions}>
        {app.status !== 'approved' ? <Button title={t('pending.checkStatus')} icon="refresh" variant="outline" onPress={refresh} loading={refreshing} testID="appstatus-refresh" /> : null}
        <Button title={t('common.done')} variant="ghost" onPress={done} testID="appstatus-done" />
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  gap: { marginBottom: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  explain: { marginTop: spacing.sm, marginBottom: spacing.md },
  fact: { marginTop: spacing.sm },
  factValue: { marginTop: 2 },
  actions: { gap: spacing.sm },
});

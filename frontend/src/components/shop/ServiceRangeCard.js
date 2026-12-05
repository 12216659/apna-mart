import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Chip, InlineAlert, Input, useToast } from '../common';
import { useShopMutations } from '../../hooks/useShop';
import { useLanguage } from '../../context/LanguageContext';
import { errorMessage } from '../../utils/errorMessage';
import { formatDate, formatRange } from '../../utils/format';
import { colors, spacing } from '../../theme';

/**
 * The store's service range (shopkeeper, Store settings). The shopkeeper cannot change it directly:
 * they send a request and an Apna Mart admin approves or rejects it. Every value shown here comes
 * from GET /shopkeeper/store (own range, effective range after the platform cap, latest request).
 */
export default function ServiceRangeCard({ store }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const toast = useToast();
  const { requestRange, cancelRangeRequest } = useShopMutations();
  const [editing, setEditing] = useState(false);
  const [metres, setMetres] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const req = store.serviceRangeRequest;
  const pending = req?.status === 'pending' ? req : null;
  const capped = store.effectiveRadiusMetres != null && store.effectiveRadiusMetres < store.serviceRadiusMetres;

  const send = async () => {
    setError('');
    if (!metres) {
      setError(t('shop.range.pick'));
      return;
    }
    try {
      await requestRange.mutateAsync({ serviceRadiusMetres: metres, reason: reason.trim() });
      toast.show(t('shop.range.sent'), 'success');
      setEditing(false);
      setMetres(null);
      setReason('');
    } catch (e) {
      setError(e?.fieldErrors?.serviceRadiusMetres || e?.fieldErrors?.reason || errorMessage(e, t));
    }
  };

  const cancel = async () => {
    try {
      await cancelRangeRequest.mutateAsync();
      toast.show(t('shop.range.cancelled'), 'info');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <Card style={styles.card} testID="service-range-card">
      <AppText variant="h3">{t('shop.range.title')}</AppText>
      <AppText variant="bodySm" color={colors.textSecondary} style={styles.gap}>
        {t('shop.range.current', { range: formatRange(store.effectiveRadiusMetres ?? store.serviceRadiusMetres) })}
      </AppText>
      {capped ? (
        <AppText variant="caption" color={colors.textSecondary} style={styles.gapXs}>
          {t('shop.range.capped', { own: formatRange(store.serviceRadiusMetres), max: formatRange(store.maxServiceRadiusMetres) })}
        </AppText>
      ) : null}

      {pending ? (
        <InlineAlert tone="info" message={t('shop.range.pending', { range: formatRange(pending.requestedMetres), date: formatDate(pending.requestedAt, lang) })} style={styles.alert}>
          <Button title={t('shop.range.cancel')} size="sm" variant="ghost" fullWidth={false} loading={cancelRangeRequest.isPending} onPress={cancel} testID="range-cancel" />
        </InlineAlert>
      ) : req?.status === 'rejected' ? (
        <InlineAlert tone="warning" message={t('shop.range.rejected', { range: formatRange(req.requestedMetres), reason: req.decisionReason || '' })} style={styles.alert} />
      ) : null}

      {!pending && !editing ? (
        <Button title={t('shop.range.change')} icon="resize-outline" variant="outline" size="sm" fullWidth={false} onPress={() => setEditing(true)} style={styles.alert} testID="range-change" />
      ) : null}

      {!pending && editing ? (
        <View style={styles.alert}>
          <AppText variant="label" style={styles.label}>
            {t('shop.range.newRange')}
          </AppText>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {(store.serviceRangeOptions || []).map((o) => (
              <Chip
                key={o.metres}
                label={formatRange(o.metres)}
                selected={metres === o.metres}
                disabled={!o.allowed || o.metres === store.serviceRadiusMetres}
                onPress={() => setMetres(o.metres)}
                testID={`range-opt-${o.metres}`}
              />
            ))}
          </View>
          <AppText variant="caption" color={colors.textMuted} style={styles.label}>
            {t('shop.range.maxNote', { max: formatRange(store.maxServiceRadiusMetres) })}
          </AppText>
          <Input label={t('shop.range.reason')} value={reason} onChangeText={setReason} placeholder={t('shop.range.reasonPlaceholder')} maxLength={300} multiline testID="range-reason" />
          <InlineAlert message={error} />
          <View style={styles.actions}>
            <Button title={t('common.cancel')} variant="ghost" size="sm" fullWidth={false} onPress={() => (setEditing(false), setError(''), setMetres(null))} />
            <Button title={t('shop.range.send')} size="sm" fullWidth={false} loading={requestRange.isPending} onPress={send} testID="range-send" />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.lg },
  gap: { marginTop: spacing.xs },
  gapXs: { marginTop: 2 },
  alert: { marginTop: spacing.md },
  label: { marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
});

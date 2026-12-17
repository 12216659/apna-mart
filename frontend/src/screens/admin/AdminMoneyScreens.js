// Admin Reports and Settings (F10). Reports: completed-order sales, commission and partner payouts
// for a date range, by store and by day. Settings: commission rate, partner payout per delivery,
// Cash on Delivery on/off, the maximum store service range (caps every store's own range), plus language.
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Chip, ErrorState, InlineAlert, Input, Skeleton, useToast } from '../../components/common';
import { AdminPage, AdminRow, AdminSection, tabular } from '../../components/admin/AdminKit';
import { useAdminMutations, useAdminReports, useAdminSettings } from '../../hooks/useAdmin';
import { useLanguage } from '../../context/LanguageContext';
import { rangeFor } from '../shopkeeper/EarningsScreen';
import { LANGUAGES } from '../../config/constants';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency, formatDate, formatRange } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

const RANGE_KEYS = ['today', 'week', 'month'];

export function AdminReportsScreen({ navigation }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const [preset, setPreset] = useState('week');
  const r = useAdminReports(rangeFor(preset));
  const d = r.data;
  const maxDay = Math.max(1, ...(d?.byDay || []).map((x) => x.gmv));

  return (
    <AdminPage
      title={t('admin.reports')}
      actions={
        <View style={styles.chips}>
          {RANGE_KEYS.map((k) => (
            <Chip key={k} label={t(`shop.earn.ranges.${k}`)} selected={preset === k} onPress={() => setPreset(k)} testID={`admin-range-${k}`} />
          ))}
        </View>
      }
      refreshing={r.isRefetching}
      onRefresh={r.refetch}
    >
      {r.error && !d ? (
        <ErrorState error={r.error} onRetry={r.refetch} />
      ) : !d ? (
        <Skeleton height={200} borderRadius={radius.md} />
      ) : (
        <>
          <AppText variant="bodySm" color={colors.textSecondary}>
            {`${formatDate(d.from, lang)} – ${formatDate(d.to, lang)}`}
          </AppText>
          <View style={styles.figures}>
            {[
              [formatCurrency(d.gmv), t('admin.report.gmv')],
              [formatCurrency(d.commission), t('admin.report.commission', { rate: Math.round(d.commissionRate * 1000) / 10 })],
              [formatCurrency(d.partnerPayouts), t('admin.report.payouts')],
              [`${d.completed}/${d.orders}`, t('admin.report.completedOf')],
              [String(d.cancelled), t('admin.report.cancelled')],
            ].map(([v, l]) => (
              <View key={l} style={styles.figure}>
                <AppText variant="h2" style={tabular}>
                  {v}
                </AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {l}
                </AppText>
              </View>
            ))}
          </View>

          <AdminSection title={t('admin.report.byDay')}>
            {d.byDay.length ? (
              <View style={styles.panel}>
                {d.byDay.map((day) => (
                  <View key={day.date} style={styles.dayRow}>
                    <AppText variant="caption" color={colors.textSecondary} style={styles.dayLabel}>
                      {formatDate(day.date, lang, { day: 'numeric', month: 'short' })}
                    </AppText>
                    <View style={styles.dayTrack}>
                      <View style={[styles.dayFill, { width: `${Math.round((day.gmv / maxDay) * 100)}%` }]} />
                    </View>
                    <AppText variant="label" style={[styles.dayValue, tabular]}>
                      {formatCurrency(day.gmv)}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="bodySm" color={colors.textSecondary}>
                {t('admin.report.empty')}
              </AppText>
            )}
          </AdminSection>

          <AdminSection title={t('admin.report.byStore')}>
            {d.byStore.length ? (
              <View style={styles.list}>
                {d.byStore.map((s, i) => (
                  <View key={s.storeId} style={i > 0 && styles.divider}>
                    <AdminRow
                      title={s.name}
                      subtitle={t('admin.report.storeLine', { count: s.orders, commission: formatCurrency(s.commission) })}
                      meta={formatCurrency(s.gmv)}
                      onPress={() => navigation.navigate('AdminStoreDetail', { id: s.storeId })}
                    />
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="bodySm" color={colors.textSecondary}>
                {t('admin.report.empty')}
              </AppText>
            )}
          </AdminSection>
          <AppText variant="caption" color={colors.textMuted} style={styles.note}>
            {t('admin.report.note')}
          </AppText>
        </>
      )}
    </AdminPage>
  );
}

/** Text fields hold strings; this parses and validates them like the backend does. */
export function parseSettingsForm({ commissionPercent, partnerPay }) {
  const errors = {};
  const pct = Number(commissionPercent);
  const pay = Number(partnerPay);
  if (!/^\d+(\.\d)?$/.test(String(commissionPercent).trim()) || pct < 0 || pct > 30) errors.commissionPercent = 'admin.config.v.commission';
  if (!/^\d+$/.test(String(partnerPay).trim()) || pay < 0 || pay > 200) errors.partnerPay = 'admin.config.v.payout';
  return { errors, values: { commissionRate: Math.round(pct * 10) / 1000, partnerPay: pay } };
}

export function AdminSettingsScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { lang, changeLanguage } = useLanguage();
  const s = useAdminSettings();
  const { updateSettings } = useAdminMutations();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});

  // Seed the form once from the server (render-time adjustment, no effect).
  if (s.data && !form) {
    setForm({ commissionPercent: String(Math.round(s.data.commissionRate * 1000) / 10), partnerPay: String(s.data.partnerPay), codEnabled: s.data.codEnabled, maxServiceRadiusMetres: s.data.maxServiceRadiusMetres });
  }

  const save = async () => {
    const parsed = parseSettingsForm(form);
    setErrors(parsed.errors);
    if (Object.keys(parsed.errors).length) return;
    try {
      await updateSettings.mutateAsync({ ...parsed.values, codEnabled: form.codEnabled, maxServiceRadiusMetres: form.maxServiceRadiusMetres });
      toast.show(t('admin.config.saved'), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <AdminPage title={t('admin.config.title')}>
      {s.isLoading || !form ? (
        s.error ? <ErrorState error={s.error} onRetry={s.refetch} /> : <Skeleton height={240} borderRadius={radius.md} />
      ) : (
        <View style={styles.settings}>
          <AdminSection title={t('admin.config.money')} style={styles.first}>
            <View style={styles.panel}>
              <Input
                label={t('admin.config.commission')}
                value={form.commissionPercent}
                onChangeText={(v) => setForm((f) => ({ ...f, commissionPercent: v }))}
                keyboardType="decimal-pad"
                hint={t('admin.config.commissionHint')}
                error={errors.commissionPercent ? t(errors.commissionPercent) : undefined}
                testID="settings-commission"
              />
              <Input
                label={t('admin.config.payout')}
                value={form.partnerPay}
                onChangeText={(v) => setForm((f) => ({ ...f, partnerPay: v }))}
                keyboardType="number-pad"
                prefix="₹"
                hint={t('admin.config.payoutHint')}
                error={errors.partnerPay ? t(errors.partnerPay) : undefined}
                testID="settings-payout"
              />
            </View>
          </AdminSection>

          <AdminSection title={t('admin.config.payments')}>
            <View style={[styles.panel, styles.switchRow]}>
              <View style={styles.flex}>
                <AppText variant="bodyMedium">{t('admin.config.cod')}</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  {form.codEnabled ? t('admin.config.codOn') : t('admin.config.codOff')}
                </AppText>
              </View>
              <Switch
                value={form.codEnabled}
                onValueChange={(v) => setForm((f) => ({ ...f, codEnabled: v }))}
                trackColor={{ true: colors.primary, false: colors.border }}
                thumbColor={colors.surface} activeThumbColor={colors.surface}
                accessibilityLabel={t('admin.config.cod')}
                testID="settings-cod"
              />
            </View>
            {!form.codEnabled ? <InlineAlert tone="warning" message={t('admin.config.codWarning')} style={styles.gapSm} /> : null}
          </AdminSection>

          <AdminSection title={t('admin.config.rules')}>
            <View style={styles.panel}>
              <AppText variant="bodyMedium">{t('admin.config.maxRange')}</AppText>
              <AppText variant="caption" color={colors.textSecondary} style={[styles.gapXs, styles.gapBottom]}>
                {t('admin.config.maxRangeHint')}
              </AppText>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {(s.data.serviceRangeOptions || []).map((m) => (
                  <Chip key={m} label={formatRange(m)} selected={form.maxServiceRadiusMetres === m} onPress={() => setForm((f) => ({ ...f, maxServiceRadiusMetres: m }))} testID={`settings-maxrange-${m}`} />
                ))}
              </View>
              {form.maxServiceRadiusMetres < s.data.maxServiceRadiusMetres ? <InlineAlert tone="warning" message={t('admin.config.maxRangeLower', { range: formatRange(form.maxServiceRadiusMetres) })} style={styles.gapSm} /> : null}
            </View>
          </AdminSection>

          <Button title={t('admin.config.save')} onPress={save} loading={updateSettings.isPending} fullWidth={false} style={styles.save} testID="settings-save" />

          <AdminSection title={t('profile.language')}>
            <View style={styles.chips}>
              {LANGUAGES.map((l) => (
                <Chip key={l.code} label={l.label} selected={lang === l.code} onPress={() => changeLanguage(l.code)} />
              ))}
            </View>
          </AdminSection>
        </View>
      )}
    </AdminPage>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: 0 },
  flex: { flex: 1 },
  gapXs: { marginTop: 2 },
  gapSm: { marginTop: spacing.sm },
  gapBottom: { marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxl, paddingVertical: spacing.md, marginTop: spacing.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  figure: { minWidth: 120 },
  panel: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 6 },
  dayLabel: { width: 56 },
  dayTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  dayFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 5 },
  dayValue: { width: 72, textAlign: 'right' },
  note: { marginTop: spacing.lg },
  settings: { maxWidth: 640 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  save: { marginTop: spacing.xl },
});

// Earnings (F7): completed orders in a date range – gross, platform commission and net, plus a
// per-day breakdown. All amounts come from GET /shopkeeper/earnings.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Card, Chip, EmptyState, ErrorState, Header, Screen, SectionHeader, Skeleton } from '../../components/common';
import { useShopEarnings } from '../../hooks/useShop';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrency, formatDate } from '../../utils/format';
import { colors, radius, spacing } from '../../theme';

export const RANGES = { today: 0, week: 6, month: 29 };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Date range (local days, inclusive) for a preset. */
export function rangeFor(preset, now = new Date()) {
  const from = new Date(now);
  from.setDate(from.getDate() - (RANGES[preset] ?? 6));
  return { from: ymd(from), to: ymd(now) };
}

function Row({ label, value, strong, negative }) {
  return (
    <View style={styles.row}>
      <AppText variant={strong ? 'h3' : 'body'} color={strong ? colors.textPrimary : colors.textSecondary} style={styles.flex}>
        {label}
      </AppText>
      <AppText variant={strong ? 'h2' : 'bodyMedium'} color={negative ? colors.danger : colors.textPrimary}>
        {negative ? '− ' : ''}
        {value}
      </AppText>
    </View>
  );
}

export default function EarningsScreen() {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const [preset, setPreset] = useState('week');
  const range = rangeFor(preset);
  const earnings = useShopEarnings(range);
  const e = earnings.data;

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('shop.earn.title')} back />
      <View style={styles.chips}>
        {Object.keys(RANGES).map((k) => (
          <Chip key={k} label={t(`shop.earn.ranges.${k}`)} selected={preset === k} onPress={() => setPreset(k)} testID={`range-${k}`} />
        ))}
      </View>
      {earnings.isLoading ? (
        <Skeleton height={180} borderRadius={radius.lg} />
      ) : earnings.error ? (
        <ErrorState error={earnings.error} onRetry={earnings.refetch} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Card elevated>
            <AppText variant="caption" color={colors.textSecondary}>
              {`${formatDate(e.from, lang)} – ${formatDate(e.to, lang)}`}
            </AppText>
            <AppText variant="display" style={styles.net} testID="earn-net">
              {formatCurrency(e.net)}
            </AppText>
            <AppText variant="caption" color={colors.textSecondary}>
              {t('shop.earn.netFrom', { count: e.orders })}
            </AppText>
            <View style={styles.breakdown}>
              <Row label={t('shop.earn.gross')} value={formatCurrency(e.gross)} />
              <Row label={t('shop.earn.commission', { rate: Math.round(e.commissionRate * 1000) / 10 })} value={formatCurrency(e.commission)} negative />
              <Row label={t('shop.earn.net')} value={formatCurrency(e.net)} strong />
            </View>
          </Card>

          <SectionHeader title={t('shop.earn.byDay')} />
          {e.days.length ? (
            <Card padded={false}>
              {e.days.map((d, i) => (
                <View key={d.date} style={[styles.dayRow, i > 0 && styles.divider]}>
                  <View style={styles.flex}>
                    <AppText variant="bodyMedium">{formatDate(d.date, lang)}</AppText>
                    <AppText variant="caption" color={colors.textSecondary}>
                      {t('shop.earn.orders', { count: d.orders })}
                    </AppText>
                  </View>
                  <AppText variant="h3">{formatCurrency(d.net)}</AppText>
                </View>
              ))}
            </Card>
          ) : (
            <EmptyState icon="wallet-outline" title={t('shop.earn.empty')} body={t('shop.earn.emptyBody')} />
          )}
          <AppText variant="caption" color={colors.textSecondary} style={styles.note}>
            {t('shop.earn.note')}
          </AppText>
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  scroll: { paddingBottom: spacing.xxxl },
  net: { marginTop: spacing.xs },
  breakdown: { marginTop: spacing.lg, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  dayRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  note: { marginTop: spacing.lg },
});

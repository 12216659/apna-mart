import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import Card from '../common/Card';
import StatusBadge from './StatusBadge';
import { formatCurrency, formatDate } from '../../utils/format';
import { useLanguage } from '../../context/LanguageContext';
import { colors, spacing } from '../../theme';

/** My Orders card: id, store, date, item count, total, status; optional `detail` line and Track action. */
export default function OrderCard({ orderNumber, storeName, placedAt, itemCount, total, status, audience, pickupVerified, detail, paymentStatusLabel, onPress, onTrack, trackLabel, testID }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  return (
    <Card onPress={onPress} elevated style={styles.card} accessibilityLabel={`${storeName} ${orderNumber}`} testID={testID}>
      <View style={styles.row}>
        <AppText variant="h3" style={styles.flex} numberOfLines={1}>
          {storeName}
        </AppText>
        <StatusBadge status={status} audience={audience} pickupVerified={pickupVerified} />
      </View>
      <AppText variant="caption" color={colors.textSecondary} style={styles.meta}>
        #{orderNumber} · {formatDate(placedAt, lang)} · {t('common.items', { count: itemCount })}
      </AppText>
      {detail ? (
        <AppText variant="caption" weight="semibold" color={colors.primaryDark} style={styles.meta}>
          {detail}
        </AppText>
      ) : null}
      <View style={[styles.row, styles.footer]}>
        <View style={styles.flex}>
          <AppText variant="h2">{formatCurrency(total)}</AppText>
          {paymentStatusLabel ? (
            <AppText variant="caption" color={colors.textSecondary}>
              {paymentStatusLabel}
            </AppText>
          ) : null}
        </View>
        {onTrack ? <Button title={trackLabel} size="sm" fullWidth={false} onPress={onTrack} icon="navigate-outline" /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, marginRight: spacing.sm },
  meta: { marginTop: spacing.xs },
  footer: { marginTop: spacing.md },
});

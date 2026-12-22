import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import Card from '../common/Card';
import StatusBadge from './StatusBadge';
import { formatCurrency, formatDate } from '../../utils/format';
import { useLanguage } from '../../context/LanguageContext';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * My Orders card: id, store, date, item count, total, status; optional `detail` line and Track action.
 * With a Track action the card's content is the tappable area and the Track button sits beside it,
 * never inside it (a button inside a button is invalid on the web and can misplace taps).
 */
export default function OrderCard({ orderNumber, storeName, placedAt, itemCount, total, status, audience, pickupVerified, detail, paymentStatusLabel, onPress, onTrack, trackLabel, testID }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const body = (
    <>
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
        {onTrack ? <View style={styles.trackSpace} /> : null}
      </View>
    </>
  );
  if (!onTrack) {
    return (
      <Card onPress={onPress} elevated style={styles.card} accessibilityLabel={`${storeName} ${orderNumber}`} testID={testID}>
        {body}
      </Card>
    );
  }
  return (
    <View style={[styles.card, styles.shell, shadows.soft]}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${storeName} ${orderNumber}`} style={({ pressed }) => [styles.content, pressed && styles.pressed]} testID={testID}>
        {body}
      </Pressable>
      <View style={styles.track}>
        <Button title={trackLabel} size="sm" fullWidth={false} onPress={onTrack} icon="navigate-outline" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, marginRight: spacing.sm },
  meta: { marginTop: spacing.xs },
  footer: { marginTop: spacing.md },
  shell: { backgroundColor: colors.surface, borderRadius: radius.lg },
  content: { padding: spacing.lg, borderRadius: radius.lg },
  pressed: { opacity: 0.9 },
  trackSpace: { width: 120 }, // room for the Track button laid over this corner
  track: { position: 'absolute', right: spacing.lg, bottom: spacing.lg },
});

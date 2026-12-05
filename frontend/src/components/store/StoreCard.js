import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Avatar from '../common/Avatar';
import Chip from '../common/Chip';
import OpenStatusBadge from './OpenStatusBadge';
import { formatDistance } from '../../utils/format';
import { colors, pastelFor, spacing } from '../../theme';

/**
 * Store row (identity v3): logo on a pastel tile (as Home's store spotlight), name, open status +
 * category + distance, delivery/pickup chips.
 * Every optional field is hidden when the backend doesn't send it – no invented ratings or ETAs.
 */
export default function StoreCard({
  id,
  name,
  logoUrl,
  category,
  distanceMetres,
  isOpen,
  availability,
  rating,
  ratingCount,
  deliveryAvailable,
  pickupAvailable,
  deliveryEstimate, // string from backend, e.g. "Delivery by 10:00am" – shown only if provided
  tags = [], // [{ label, tone }] from backend
  onPress,
  note, // short warning line, e.g. "Not available at your current location"
}) {
  const { t } = useTranslation();
  const meta = [category, distanceMetres != null ? formatDistance(distanceMetres) : null].filter(Boolean).join(' · ');

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={name} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Avatar uri={logoUrl} name={name} size={64} background={pastelFor(id)} shape="square" />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <AppText variant="h3" numberOfLines={1} style={styles.flex}>
            {name}
          </AppText>
          {rating != null ? (
            <View style={styles.rating}>
              <Ionicons name="star" size={12} color={colors.accent} />
              <AppText variant="label" style={styles.ratingText}>
                {Number(rating).toFixed(1)}
                {ratingCount != null ? ` (${ratingCount})` : ''}
              </AppText>
            </View>
          ) : null}
        </View>
        {deliveryEstimate ? (
          <View style={styles.metaRow}>
            <Ionicons name="flash" size={12} color={colors.primary} />
            <AppText variant="caption" color={colors.primary} style={styles.metaText}>
              {deliveryEstimate}
            </AppText>
          </View>
        ) : null}
        <View style={styles.metaRow}>
          <OpenStatusBadge isOpen={isOpen} availability={availability} />
          {meta ? (
            <AppText variant="caption" color={colors.textSecondary} style={styles.metaText} numberOfLines={1}>
              {isOpen != null ? ' · ' : ''}
              {meta}
            </AppText>
          ) : null}
        </View>
        <View style={styles.tags}>
          {deliveryAvailable ? <Chip label={t('store.deliveryAvailable')} icon="bicycle-outline" tone="primary" /> : null}
          {pickupAvailable ? <Chip label={t('store.pickupAvailable')} icon="bag-handle-outline" tone="neutral" /> : null}
          {tags.map((tag) => (
            <Chip key={tag.label} label={tag.label} tone={tag.tone || 'highlight'} />
          ))}
        </View>
        {note ? (
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={12} color={colors.textSecondary} />
            <AppText variant="caption" color={colors.textSecondary} style={styles.metaText}>
              {note}
            </AppText>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingVertical: spacing.md },
  pressed: { opacity: 0.75 },
  body: { flex: 1, marginLeft: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.sm,
  },
  ratingText: { marginLeft: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  metaText: { marginLeft: 3, flexShrink: 1 },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
});

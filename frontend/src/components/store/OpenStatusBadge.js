import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, spacing } from '../../theme';

/**
 * Open / Closed / Temporarily unavailable with a coloured dot. Both values come from the backend:
 * `availability` is the shopkeeper's setting (open | closed | temporarily_unavailable) and `isOpen`
 * the derived flag; older payloads only carry `isOpen`. `compact` (narrow tiles) says "Paused".
 */
export default function OpenStatusBadge({ isOpen, availability, compact = false }) {
  const { t } = useTranslation();
  if (isOpen == null && !availability) return null;
  const paused = availability === 'temporarily_unavailable';
  const open = availability ? availability === 'open' : isOpen;
  const color = open ? colors.primary : paused ? colors.accentText : colors.danger;
  return (
    <View style={styles.row} testID={`store-status-${paused ? 'paused' : open ? 'open' : 'closed'}`}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText variant="label" color={color} style={styles.text}>
        {open ? t('store.open') : paused ? t(compact ? 'store.unavailableShort' : 'store.unavailable') : t('store.closed')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  text: { flexShrink: 1 }, // "Temporarily unavailable" wraps in narrow tiles instead of being cut off
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: spacing.xs },
});

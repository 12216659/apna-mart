// Where a pickup order is collected: shop, address, how far it is, and directions.
// Distance and time come from the backend; the time is an estimate and is always shown with "~".
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import Card from '../common/Card';
import AppMap from '../map/AppMap';
import useExternalApps from '../../hooks/useExternalApps';
import { formatDistance } from '../../utils/format';
import { colors, spacing } from '../../theme';

/** "850 m · ~12 min to reach", or null when the backend couldn't estimate it. */
export function travelText(travel, t) {
  return travel ? t('pickup.travel', { distance: formatDistance(travel.distanceMetres), minutes: travel.minutes }) : null;
}

/** `from` (optional): the customer's point, drawn next to the shop when `map` is on. */
export default function PickupPlaceCard({ name, address, instructions, point, from, travel, map = false, testID }) {
  const { t } = useTranslation();
  const { openDirections } = useExternalApps();
  const hasPoint = Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude);
  const markers = [
    { id: 'store', kind: 'store', ...point, label: name },
    { id: 'user', kind: 'user', ...from, label: t('track.map.you') },
  ];

  return (
    <Card padded={false} style={styles.card} testID={testID}>
      {map && hasPoint ? (
        <View style={styles.map} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppMap initialCenter={point} initialZoom={15} markers={markers} fitMarkers />
        </View>
      ) : null}
      <View style={styles.body}>
        <AppText variant="h3">{name}</AppText>
        <AppText variant="bodySm" color={colors.textSecondary}>
          {address}
        </AppText>
        {instructions ? (
          <AppText variant="caption" color={colors.textSecondary}>
            {instructions}
          </AppText>
        ) : null}
        <View style={styles.row}>
          {travel ? (
            <View style={styles.travel}>
              <Ionicons name={travel.mode === 'walk' ? 'walk-outline' : 'bicycle-outline'} size={18} color={colors.primary} />
              <AppText variant="label" style={styles.flex}>
                {travelText(travel, t)}
              </AppText>
            </View>
          ) : (
            <View style={styles.flex} />
          )}
          {hasPoint ? <Button title={t('pickup.directions')} icon="navigate" variant="secondary" size="sm" fullWidth={false} onPress={() => openDirections(point)} testID={testID ? `${testID}-directions` : undefined} /> : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  map: { height: 170, backgroundColor: colors.surfaceMuted },
  body: { padding: spacing.lg, gap: spacing.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  travel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexGrow: 1, flexBasis: 160 },
  flex: { flex: 1 },
});

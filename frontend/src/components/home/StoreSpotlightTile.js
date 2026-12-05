import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from '../common/AppText';
import Avatar from '../common/Avatar';
import PressableScale from '../common/PressableScale';
import OpenStatusBadge from '../store/OpenStatusBadge';
import { formatDistance } from '../../utils/format';
import { colors, pastelFor, radius, spacing } from '../../theme';

/**
 * Pastel store tile (reference: "Stores in spotlight" – coloured square, name top-left, artwork
 * bottom-right). Uses only backend store fields: name, logo, distance, open status.
 */
export default function StoreSpotlightTile({ id, name, logoUrl, distanceMetres, isOpen, availability, onPress, width = 136 }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={name} containerStyle={{ width }} style={[styles.tile, { backgroundColor: pastelFor(id) }]}>
      <AppText variant="label" numberOfLines={2} style={styles.name}>
        {name}
      </AppText>
      {distanceMetres != null ? (
        <View style={styles.meta}>
          <Ionicons name="walk" size={11} color={colors.textSecondary} />
          <AppText variant="micro" weight="semibold" color={colors.textSecondary}>
            {formatDistance(distanceMetres)}
          </AppText>
        </View>
      ) : null}
      <View style={styles.bottom}>
        <OpenStatusBadge isOpen={isOpen} availability={availability} compact />
        <Avatar uri={logoUrl} name={name} size={48} shape="square" background={colors.surface} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: radius.lg,
    padding: spacing.sm + 2,
    minHeight: 148,
    justifyContent: 'space-between',
  },
  name: { lineHeight: 16 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  bottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
});

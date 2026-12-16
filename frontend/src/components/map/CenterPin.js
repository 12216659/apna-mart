import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, shadows } from '../../theme';

/**
 * Pin fixed at the map's centre. The user drags the map underneath it ("draggable pin"
 * pattern) – the confirmed location is always the map centre. `lifted` raises it while dragging.
 */
export default function CenterPin({ lifted = false, icon = 'storefront' }) {
  return (
    <View pointerEvents="none" style={styles.wrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.pin, lifted && styles.lifted]}>
        <View style={[styles.head, shadows.soft]}>
          <Ionicons name={icon} size={16} color={colors.textOnPrimary} />
        </View>
        <View style={styles.stem} />
      </View>
      <View style={[styles.shadow, lifted && styles.shadowLifted]} />
    </View>
  );
}

const PIN_H = 52;

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  // Shift up so the stem's tip sits exactly on the centre point.
  pin: { alignItems: 'center', marginBottom: PIN_H },
  lifted: { transform: [{ translateY: -10 }] },
  head: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.surface },
  stem: { width: 3, height: 16, backgroundColor: colors.primaryDark, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
  shadow: { position: 'absolute', width: 10, height: 4, borderRadius: 5, backgroundColor: colors.overlay },
  shadowLifted: { width: 14, opacity: 0.5 },
});

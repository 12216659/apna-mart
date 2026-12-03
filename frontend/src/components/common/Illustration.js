import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, shadows } from '../../theme';

/**
 * Lightweight vector-style illustration built from brand shapes + icons (placeholder until
 * designed artwork is supplied). `scene`: 'stores' | 'essentials' | 'delivery' | 'hero'.
 */
const SCENES = {
  stores: { main: 'storefront', bg: colors.pastel[0], fg: colors.primary, orbit: ['location', 'navigate', 'leaf'] },
  essentials: { main: 'basket', bg: colors.pastel[2], fg: colors.accent, orbit: ['nutrition', 'egg', 'cafe'] },
  delivery: { main: 'bicycle', bg: colors.pastel[1], fg: colors.primaryDark, orbit: ['home', 'time', 'checkmark-circle'] },
  hero: { main: 'cart', bg: colors.primaryTint, fg: colors.primary, orbit: ['storefront', 'basket', 'bicycle'] },
};

const ORBIT_POS = [
  { top: '4%', right: '10%' },
  { bottom: '8%', right: '2%' },
  { bottom: '14%', left: '4%' },
];

export default function Illustration({ scene = 'hero', size = 240 }) {
  const s = SCENES[scene] || SCENES.hero;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.blob, { backgroundColor: s.bg, borderRadius: size / 2 }]} />
      <View style={[styles.ring, { borderRadius: size, borderColor: s.bg }]} />
      <View style={styles.center}>
        <View style={[styles.mainCircle, shadows.raised, { width: size * 0.5, height: size * 0.5, borderRadius: size * 0.25 }]}>
          <Ionicons name={s.main} size={size * 0.26} color={s.fg} />
        </View>
      </View>
      {s.orbit.map((icon, i) => (
        <View key={icon} style={[styles.orbit, shadows.soft, ORBIT_POS[i], { width: size * 0.2, height: size * 0.2, borderRadius: size * 0.1 }]}>
          <Ionicons name={icon} size={size * 0.09} color={i === 1 ? colors.accent : colors.primary} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  blob: { position: 'absolute', top: '8%', left: '8%', right: '8%', bottom: '8%' },
  ring: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 2, borderStyle: 'dashed', opacity: 0.9 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mainCircle: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  orbit: { position: 'absolute', backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});

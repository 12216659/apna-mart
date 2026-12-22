// Soft background texture for a tinted box (shop home): two faint rings in the top corner, a small
// dot grid and a large faded icon in the bottom corner. Purely decorative: not focusable, not touchable.
// Put it first inside a box with `overflow: 'hidden'`.
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../../theme';

const DOTS = Array.from({ length: 12 }, (_, i) => i);

/** `tone`: a theme colour for the marks; `icon`: optional Ionicons name drawn large and faded. */
export default function BoxTexture({ tone = colors.primary, icon }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.ring, styles.ringBig, { borderColor: tone }]} />
      <View style={[styles.ring, styles.ringSmall, { borderColor: tone }]} />
      <View style={styles.dots}>
        {DOTS.map((i) => (
          <View key={i} style={[styles.dot, { backgroundColor: tone }]} />
        ))}
      </View>
      {icon ? <Ionicons name={icon} size={72} color={tone} style={styles.icon} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderRadius: 999, borderWidth: 10, opacity: 0.07 },
  ringBig: { width: 120, height: 120, top: -54, right: -40 },
  ringSmall: { width: 56, height: 56, top: -20, right: 36, borderWidth: 6 },
  dots: { position: 'absolute', right: 58, bottom: 12, width: 34, flexDirection: 'row', flexWrap: 'wrap', gap: 5, opacity: 0.12 },
  dot: { width: 3, height: 3, borderRadius: 2 },
  icon: { position: 'absolute', right: -10, bottom: -14, opacity: 0.08, transform: [{ rotate: '-12deg' }] },
});

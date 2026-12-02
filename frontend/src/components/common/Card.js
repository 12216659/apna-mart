import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, shadows, spacing } from '../../theme';

/** Rounded surface. `tint` gives the pastel fills used by the reference cards. */
export default function Card({ children, onPress, tint, elevated = false, padded = true, style, accessibilityLabel, testID }) {
  const base = [
    styles.card,
    { backgroundColor: tint || colors.surface, padding: padded ? spacing.lg : 0 },
    elevated ? shadows.card : null,
    style,
  ];
  if (!onPress) {
    return (
      <View style={base} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [...base, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden' },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
});

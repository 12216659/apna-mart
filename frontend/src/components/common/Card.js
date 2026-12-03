import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, shadows, spacing } from '../../theme';

/** Rounded surface with a hairline border (identity v2). `tint` gives pastel fills; tinted cards drop the border. */
export default function Card({ children, onPress, tint, elevated = false, padded = true, style, accessibilityLabel, testID }) {
  const base = [
    styles.card,
    { backgroundColor: tint || colors.surface, padding: padded ? spacing.lg : 0, borderWidth: tint ? 0 : 1 },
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
  card: { borderRadius: radius.lg, overflow: 'hidden', borderColor: colors.border },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
});

import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, shadows, spacing } from '../../theme';

/**
 * Content surface (identity v3, Home cards): white, borderless, 14 px radius, faint shadow.
 * `tint` gives pastel fills; `outlined` keeps a hairline border (e.g. dense admin tables);
 * `elevated` lifts it a little more (soft shadow).
 */
export default function Card({ children, onPress, tint, elevated = false, outlined = false, padded = true, style, accessibilityLabel, testID }) {
  const base = [
    styles.card,
    {
      backgroundColor: tint || colors.surface,
      ...(padded ? { padding: spacing.lg } : null), // not 0: on web that would beat a caller's paddingHorizontal
      borderWidth: outlined && !tint ? 1 : 0,
    },
    tint ? null : elevated ? shadows.soft : shadows.card,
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
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [...base, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderColor: colors.border },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
});

import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '../../theme';

/** Pulsing placeholder block. Respects layout only – never shows fake content. */
export default function Skeleton({ width = '100%', height = 16, borderRadius = radius.sm, style }) {
  const [opacity] = useState(() => new Animated.Value(0.5));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.5,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.skeleton,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function SkeletonStoreRow() {
  return (
    <View style={styles.row}>
      <Skeleton width={52} height={52} borderRadius={26} />
      <View style={styles.rowText}>
        <Skeleton width="60%" height={16} />
        <Skeleton width="85%" height={12} style={styles.gap} />
        <Skeleton width="40%" height={12} style={styles.gap} />
      </View>
    </View>
  );
}

export function SkeletonTileGrid({ count = 8, columns = 4 }) {
  return (
    <View style={styles.grid}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={{
            width: `${100 / columns}%`,
            padding: spacing.xs,
            alignItems: 'center',
          }}
        >
          <Skeleton height={68} borderRadius={radius.md} />
          <Skeleton width="70%" height={10} style={styles.gap} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  rowText: { flex: 1, marginLeft: spacing.md },
  gap: { marginTop: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
});

import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { colors, shadows, spacing } from '../../theme';

/**
 * Custom bottom tab bar matching the reference: white, rounded top, outline icons;
 * the active tab shows a filled green icon, its label and a short green underline.
 * Each route passes `options.tabBarIcon` as an Ionicons base name (e.g. "home").
 */
export default function TabBar({ state, descriptors, navigation }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, shadows.raised, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const focused = state.index === index;
        const label = options.tabBarLabel ?? options.title ?? route.name;
        const iconBase = options.tabBarIconName || 'ellipse';
        const badge = options.tabBarBadge;

        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={typeof label === 'string' ? label : route.name}
            testID={`tab-${route.name}`}
            style={styles.item}
          >
            <View>
              <Ionicons name={focused ? iconBase : `${iconBase}-outline`} size={24} color={focused ? colors.primary : colors.textSecondary} />
              {badge ? <View style={styles.dot} /> : null}
            </View>
            {/* Labels are always visible (icons alone aren't clear enough); the active tab is green + underlined. */}
            <AppText variant="micro" color={focused ? colors.primary : colors.textSecondary} numberOfLines={1} style={styles.label}>
              {label}
            </AppText>
            <View style={[styles.indicator, !focused && styles.indicatorHidden]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: spacing.md,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', minHeight: 48 },
  label: { marginTop: 2 },
  indicator: { width: 22, height: 3, borderRadius: 2, backgroundColor: colors.primary, marginTop: 3 },
  indicatorHidden: { backgroundColor: 'transparent' },
  dot: { position: 'absolute', top: -1, right: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});

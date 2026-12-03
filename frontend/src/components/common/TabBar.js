import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { colors, spacing } from '../../theme';

/**
 * Bottom tab bar (identity v2): flat white bar with a hairline top border; the active tab gets a
 * teal bar along its top edge, a filled icon and a bold label (labels always visible).
 * `accessory` renders just above the bar – e.g. the floating cart bar on customer tabs.
 * Each route passes `options.tabBarIconName` as an Ionicons base name (e.g. "home").
 */
export default function TabBar({ state, descriptors, navigation, accessory }) {
  const insets = useSafeAreaInsets();
  return (
    <View>
      {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]} accessibilityRole="tablist">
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
              <View style={[styles.indicator, focused && styles.indicatorOn]} />
              <View>
                <Ionicons name={focused ? iconBase : `${iconBase}-outline`} size={23} color={focused ? colors.primary : colors.textMuted} />
                {badge ? <View style={styles.dot} /> : null}
              </View>
              <AppText variant="micro" weight={focused ? 'extrabold' : 'semibold'} color={focused ? colors.primary : colors.textMuted} numberOfLines={1} style={styles.label}>
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  accessory: { position: 'absolute', left: 0, right: 0, bottom: '100%' },
  bar: { flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', minHeight: 52, paddingTop: spacing.sm },
  indicator: { position: 'absolute', top: 0, width: 32, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: 'transparent' },
  indicatorOn: { backgroundColor: colors.primary },
  label: { marginTop: 3 },
  dot: { position: 'absolute', top: -1, right: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});

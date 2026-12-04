import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { categoryIcon } from '../../utils/categoryIcon';
import { colors, spacing } from '../../theme';

/**
 * Icon + label category shortcuts under the Home search bar (reference: the pinned "All · Winter ·
 * Electronics…" strip with an underline on the active tab). "All" is the Home feed itself; every
 * other tab opens that category's stores. Sits on the green header, so it uses on-dark colours.
 */
export default function CategoryTabs({ categories = [], onSelect }) {
  const { t } = useTranslation();
  const tabs = [
    { id: 'all', name: t('home.allTab'), icon: 'grid' },
    ...categories.map((c) => ({
      ...c,
      icon: categoryIcon(c.slug).replace('-outline', ''),
    })),
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityRole="tablist" accessibilityLabel={t('home.categoryTabs')}>
      {tabs.map((tab) => {
        const active = tab.id === 'all';
        return (
          <Pressable
            key={tab.id}
            onPress={() => !active && onSelect?.(tab)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.name}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            testID={`home-tab-${tab.id}`}
          >
            <Ionicons name={active ? tab.icon : `${tab.icon}-outline`} size={20} color={active ? colors.textOnPrimary : colors.onPrimaryMuted} />
            <AppText variant="micro" weight={active ? 'extrabold' : 'semibold'} color={active ? colors.textOnPrimary : colors.onPrimaryMuted} numberOfLines={1} style={styles.label}>
              {tab.name}
            </AppText>
            <View style={[styles.underline, active && styles.underlineOn]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.sm, gap: spacing.xs },
  tab: {
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    minWidth: 64,
    maxWidth: 132,
  },
  pressed: { opacity: 0.7 },
  label: { marginTop: 3 },
  underline: {
    marginTop: 6,
    height: 3,
    width: '80%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: 'transparent',
  },
  underlineOn: { backgroundColor: colors.textOnPrimary },
});

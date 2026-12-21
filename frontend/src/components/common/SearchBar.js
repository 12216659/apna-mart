import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { useLanguage } from '../../context/LanguageContext';
import { colors, fontFamilyFor, radius, shadows, spacing, MAX_FONT_SCALE } from '../../theme';

const ROTATE_MS = 2600;

/**
 * Search field (identity v3): rounded rectangle, hairline border, green icon. `elevated` drops the
 * border for a soft shadow – used on the green Home header.
 * Pass `onPress` (and no onChangeText) to use it as a tappable entry that opens the Search screen.
 * `hints` (e.g. backend popular searches) rotate as "Search for "milk"" while the field is empty.
 */
export default function SearchBar({ value, onChangeText, onSubmit, onPress, onFilterPress, filterCount, filterTestID, placeholder, hints, autoFocus, muted, elevated, testID }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const readOnly = Boolean(onPress && !onChangeText);
  const [hintIndex, setHintIndex] = useState(0);
  const rotating = Array.isArray(hints) && hints.length > 1 && !value;
  useEffect(() => {
    if (!rotating) return undefined;
    const id = setInterval(() => setHintIndex((i) => (i + 1) % hints.length), ROTATE_MS);
    return () => clearInterval(id);
  }, [rotating, hints]);
  const hint = hints?.length ? t('common.searchFor', { term: hints[hintIndex % hints.length] }) : null;

  const content = (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: muted ? colors.surfaceMuted : colors.surface,
          borderColor: muted || elevated ? 'transparent' : colors.border,
        },
        elevated && shadows.soft,
      ]}
    >
      <Ionicons name="search" size={19} color={colors.primary} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={hint || placeholder || t('common.search')}
        placeholderTextColor={colors.textMuted}
        returnKeyType="search"
        autoFocus={autoFocus}
        editable={!readOnly}
        pointerEvents={readOnly ? 'none' : 'auto'}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        accessibilityLabel={placeholder || t('common.search')}
        style={[styles.input, { fontFamily: fontFamilyFor('regular', lang) }]}
      />
      {value && onChangeText ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.clear')}>
          <Ionicons name="close-circle" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
      {onFilterPress ? (
        <>
          <View style={styles.divider} />
          <Pressable onPress={onFilterPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.filter')} testID={filterTestID}>
            <Ionicons name="options-outline" size={20} color={filterCount ? colors.primary : colors.textPrimary} />
            {filterCount ? (
              <View style={styles.badge}>
                <AppText variant="micro" color={colors.surface} style={styles.badgeText}>
                  {filterCount}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        </>
      ) : null}
    </View>
  );

  if (readOnly) {
    return (
      <Pressable onPress={onPress} accessibilityRole="search" accessibilityLabel={placeholder || t('common.search')}>
        {content}
      </Pressable>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  bar: {
    height: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    paddingVertical: 0,
    ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }),
  },
  divider: {
    width: 1,
    height: 22,
    backgroundColor: colors.border,
    marginHorizontal: spacing.xs,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, lineHeight: 12 },
});

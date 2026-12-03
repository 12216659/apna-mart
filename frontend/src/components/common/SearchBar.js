import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { useLanguage } from '../../context/LanguageContext';
import { colors, fontFamilyFor, radius, spacing, MAX_FONT_SCALE } from '../../theme';

/**
 * Pill search field from the reference Home screen: search icon, input, divider, filter button.
 * Pass `onPress` (and no onChangeText) to use it as a tappable entry that opens the Search screen.
 */
export default function SearchBar({ value, onChangeText, onSubmit, onPress, onFilterPress, placeholder, autoFocus, muted, testID }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const readOnly = Boolean(onPress && !onChangeText);

  const content = (
    <View style={[styles.bar, { backgroundColor: muted ? colors.surfaceMuted : colors.surface }]}>
      <Ionicons name="search-outline" size={20} color={colors.textSecondary} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder || t('common.search')}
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
          <Pressable onPress={onFilterPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.filter')}>
            <Ionicons name="options-outline" size={20} color={colors.textPrimary} />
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
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  input: { flex: 1, fontSize: 15, color: colors.textPrimary, paddingVertical: 0, ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }) },
  divider: { width: 1, height: 22, backgroundColor: colors.border, marginHorizontal: spacing.xs },
});

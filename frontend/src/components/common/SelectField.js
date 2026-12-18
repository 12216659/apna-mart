import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import BottomSheet from './BottomSheet';
import { useLanguage } from '../../context/LanguageContext';
import { colors, fontFamilyFor, radius, spacing, MAX_FONT_SCALE } from '../../theme';

/**
 * Dropdown that looks like Input: tapping it opens a bottom sheet with a search box and the options.
 * options: [{ value, label }]. `footerOption` (optional { value, label, icon }) is always listed last.
 */
export default function SelectField({ label, value, options, onSelect, onClose, placeholder, sheetTitle, searchPlaceholder, error, disabled = false, footerOption, testID }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const chosen = [...options, ...(footerOption ? [footerOption] : [])].find((o) => o.value === value);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
    onClose?.();
  };
  const choose = (v) => {
    onSelect(v);
    close();
  };

  const row = (o) => {
    const selected = o.value === value;
    return (
      <Pressable key={o.value} onPress={() => choose(o.value)} accessibilityRole="button" accessibilityState={{ selected }} style={styles.option} testID={testID ? `${testID}-option-${o.value}` : undefined}>
        {o.icon ? <Ionicons name={o.icon} size={18} color={colors.primary} /> : null}
        <AppText variant={selected ? 'bodyMedium' : 'body'} color={o.icon ? colors.primary : selected ? colors.primaryDark : colors.textPrimary} style={styles.optionLabel}>
          {o.label}
        </AppText>
        {selected ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText variant="label" color={colors.textPrimary} style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: chosen?.label || placeholder }}
        accessibilityHint={error}
        accessibilityState={{ disabled, expanded: open }}
        style={[styles.field, { borderColor: error ? colors.danger : open ? colors.primary : colors.border, backgroundColor: disabled ? colors.surfaceMuted : colors.surface }]}
        testID={testID}
      >
        <AppText variant="body" color={chosen ? colors.textPrimary : colors.textMuted} numberOfLines={1} style={styles.value}>
          {chosen?.label || placeholder}
        </AppText>
        <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
      </Pressable>
      {error ? (
        <AppText variant="caption" color={colors.danger} style={styles.helper} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}

      <BottomSheet visible={open} onClose={close} title={sheetTitle || label}>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.textMuted}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            accessibilityLabel={searchPlaceholder}
            autoCorrect={false}
            style={[styles.searchInput, { fontFamily: fontFamilyFor('regular', lang) }]}
            testID={testID ? `${testID}-search` : undefined}
          />
        </View>
        {shown.map(row)}
        {!shown.length ? (
          <AppText variant="body" color={colors.textSecondary} style={styles.empty}>
            {t('common.noMatches')}
          </AppText>
        ) : null}
        {footerOption ? row(footerOption) : null}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { marginBottom: spacing.xs },
  field: { minHeight: 48, borderWidth: 1.5, borderRadius: radius.lg, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  value: { flex: 1 },
  helper: { marginTop: spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: spacing.md, marginVertical: spacing.md },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, color: colors.textPrimary, paddingVertical: spacing.sm, ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }) },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, borderBottomWidth: 1, borderBottomColor: colors.border },
  optionLabel: { flex: 1 },
  empty: { paddingVertical: spacing.lg, textAlign: 'center' },
});

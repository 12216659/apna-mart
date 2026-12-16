import { forwardRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import { useLanguage } from '../../context/LanguageContext';
import { colors, fontFamilyFor, radius, spacing, MAX_FONT_SCALE } from '../../theme';

/** Text field with label, inline error, optional left icon, trailing action (`right`) and password visibility toggle. */
const Input = forwardRef(function Input({ label, error, hint, leftIcon, prefix, secure = false, right, style, inputStyle, editable = true, testID, onFocus, onBlur, ...rest }, ref) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secure);

  const borderColor = error ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <View style={[styles.wrap, style]}>
      {label ? (
        <AppText variant="label" color={colors.textPrimary} style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.field,
          {
            borderColor,
            backgroundColor: editable ? colors.surface : colors.surfaceMuted,
          },
        ]}
      >
        {leftIcon ? <Ionicons name={leftIcon} size={18} color={colors.textSecondary} style={styles.leftIcon} /> : null}
        {prefix ? (
          <AppText variant="bodyMedium" color={colors.textPrimary} style={styles.prefix}>
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          ref={ref}
          testID={testID}
          editable={editable}
          secureTextEntry={hidden}
          placeholderTextColor={colors.textMuted}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          accessibilityLabel={label}
          accessibilityHint={error || hint}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, { fontFamily: fontFamilyFor('regular', lang) }, inputStyle]}
          {...rest}
        />
        {secure ? (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={12} accessibilityRole="button" accessibilityLabel={hidden ? t('common.showPassword') : t('common.hidePassword')}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.textSecondary} />
          </Pressable>
        ) : null}
        {right}
      </View>
      {error ? (
        <AppText variant="caption" color={colors.danger} style={styles.helper} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" color={colors.textSecondary} style={styles.helper}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});

export default Input;

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { marginBottom: spacing.xs },
  field: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  leftIcon: { marginRight: spacing.sm },
  prefix: {
    marginRight: spacing.sm,
    paddingRight: spacing.sm,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    color: colors.textPrimary,
    paddingVertical: spacing.md,
    ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }),
  },
  helper: { marginTop: spacing.xs },
});

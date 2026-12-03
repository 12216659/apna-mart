import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import IconButton from './IconButton';
import { useLanguage } from '../../context/LanguageContext';
import { LANGUAGES } from '../../config/constants';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * Three-dot (⋮) button that opens a small menu to pick the app language.
 * `onDark` styles the trigger for green headers.
 */
export default function LanguageMenu({ onDark = false, testID = 'language-menu' }) {
  const { t } = useTranslation();
  const { lang, changeLanguage } = useLanguage();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  const pick = async (code) => {
    setOpen(false);
    if (code !== lang) await changeLanguage(code);
  };

  return (
    <>
      <IconButton
        icon="ellipsis-vertical"
        variant={onDark ? 'onDark' : 'surface'}
        size={40}
        iconSize={20}
        onPress={() => setOpen(true)}
        accessibilityLabel={t('language.title')}
        testID={testID}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t('common.close')}>
          <View style={[styles.menu, shadows.raised, { top: insets.top + spacing.xxxl + spacing.lg }]} accessibilityRole="menu">
            <AppText variant="label" color={colors.textSecondary} style={styles.heading}>
              {t('language.title')}
            </AppText>
            {LANGUAGES.map((l) => {
              const selected = l.code === lang;
              return (
                <Pressable
                  key={l.code}
                  onPress={() => pick(l.code)}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected }}
                  accessibilityLabel={l.label}
                  testID={`${testID}-${l.code}`}
                  style={({ pressed }) => [styles.item, (pressed || selected) && styles.itemActive]}
                >
                  <AppText variant="bodyMedium" color={selected ? colors.primaryDark : colors.textPrimary} style={styles.label}>
                    {l.label}
                  </AppText>
                  {selected ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  menu: {
    position: 'absolute',
    right: spacing.screen,
    minWidth: 190,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
  },
  heading: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: spacing.lg },
  itemActive: { backgroundColor: colors.primaryTint },
  label: { flex: 1 },
});

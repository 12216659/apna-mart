import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import Button from './Button';
import { colors, radius, shadows, spacing } from '../../theme';

/** Centered confirm dialog (e.g. "Replace cart?", "Clear cart?", "Log out?"). */
export default function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  const { t } = useTranslation();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={loading ? undefined : onCancel} accessibilityLabel={t('common.close')}>
        <Pressable style={[styles.card, shadows.raised]} onPress={() => {}} accessibilityViewIsModal>
          <AppText variant="h2" accessibilityRole="header">
            {title}
          </AppText>
          {message ? (
            <AppText variant="body" color={colors.textSecondary} style={styles.msg}>
              {message}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            <Button
              title={cancelLabel || t('common.cancel')}
              variant="ghost"
              onPress={onCancel}
              disabled={loading}
              style={styles.flex}
            />
            <Button
              title={confirmLabel || t('common.confirm')}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              loading={loading}
              style={styles.flex}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.xxl },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xxl, maxWidth: 420, width: '100%', alignSelf: 'center' },
  msg: { marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xxl },
  flex: { flex: 1 },
});

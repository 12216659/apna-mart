import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import { colors, radius, spacing } from '../../theme';

const TONES = {
  danger: { bg: colors.dangerTint, fg: colors.danger, icon: 'alert-circle' },
  info: { bg: colors.infoTint, fg: colors.info, icon: 'information-circle' },
  success: { bg: colors.primaryTint, fg: colors.primaryDark, icon: 'checkmark-circle' },
  warning: { bg: colors.accentTint, fg: colors.accentText, icon: 'warning' },
};

/** Form-level message (e.g. wrong password, OTP expired). Announced to screen readers. */
export default function InlineAlert({ message, tone = 'danger', children, style }) {
  if (!message) return null;
  const t = TONES[tone] || TONES.danger;
  return (
    <View style={[styles.box, { backgroundColor: t.bg }, style]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Ionicons name={t.icon} size={18} color={t.fg} style={styles.icon} />
      <View style={styles.flex}>
        <AppText variant="bodySm" color={t.fg}>
          {message}
        </AppText>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.lg },
  icon: { marginRight: spacing.sm, marginTop: 1 },
  flex: { flex: 1 },
});

import { ActivityIndicator, StyleSheet, View } from 'react-native';

import AppText from './AppText';
import { colors, spacing } from '../../theme';

export default function Loader({ label, fullScreen = false }) {
  return (
    <View style={[styles.wrap, fullScreen && styles.full]} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size="large" color={colors.primary} />
      {label ? (
        <AppText variant="bodySm" color={colors.textSecondary} style={styles.label}>
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  full: { flex: 1 },
  label: { marginTop: spacing.md },
});

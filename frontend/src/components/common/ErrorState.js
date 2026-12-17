import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import Button from './Button';
import { errorMessage } from '../../utils/errorMessage';
import { ERROR_CODES } from '../../config/errorCodes';
import { colors, spacing } from '../../theme';

/** Full-area error with retry. Pass the normalised ApiError as `error`, or a `message`. */
export default function ErrorState({ error, message, onRetry, style }) {
  const { t } = useTranslation();
  const offline = error?.code === ERROR_CODES.NETWORK;
  return (
    <View style={[styles.wrap, style]} accessibilityRole="alert">
      <View style={styles.iconCircle}>
        <Ionicons name={offline ? 'cloud-offline-outline' : 'alert-circle-outline'} size={36} color={colors.danger} />
      </View>
      <AppText variant="body" align="center" style={styles.msg}>
        {message || errorMessage(error, t)}
      </AppText>
      {onRetry ? <Button title={t('common.retry')} icon="refresh" onPress={onRetry} variant="outline" fullWidth={false} style={styles.btn} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, flexGrow: 1 },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.dangerTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  msg: { marginBottom: spacing.xl, maxWidth: 320 },
  btn: { alignSelf: 'center' },
});

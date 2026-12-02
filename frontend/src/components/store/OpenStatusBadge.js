import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import { colors, spacing } from '../../theme';

/** Open / Closed with a coloured dot. `isOpen` comes from the backend (store hours are server-side). */
export default function OpenStatusBadge({ isOpen }) {
  const { t } = useTranslation();
  if (isOpen == null) return null;
  const color = isOpen ? colors.primary : colors.danger;
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText variant="label" color={color}>
        {isOpen ? t('store.open') : t('store.closed')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: spacing.xs },
});

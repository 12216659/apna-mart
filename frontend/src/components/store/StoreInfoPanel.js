import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Card from '../common/Card';
import { formatCurrency, formatDistance } from '../../utils/format';
import { colors, spacing } from '../../theme';

function Row({ icon, label, value }) {
  if (!value) return null;
  return (
    <View style={styles.row} accessible accessibilityLabel={label ? `${label}: ${value}` : value}>
      <Ionicons name={icon} size={18} color={colors.textSecondary} style={styles.icon} />
      <View style={styles.flex}>
        {label ? (
          <AppText variant="caption" color={colors.textSecondary}>
            {label}
          </AppText>
        ) : null}
        <AppText variant="bodySm">{value}</AppText>
      </View>
    </View>
  );
}

/** Address, hours, minimum order and service radius – exactly as the backend sends them. */
export default function StoreInfoPanel({ store }) {
  const { t } = useTranslation();
  return (
    <Card style={styles.card}>
      <Row icon="location-outline" label={t('store.address')} value={store.address} />
      <Row icon="time-outline" label={t('store.hours')} value={store.hoursLabel} />
      <Row icon="wallet-outline" value={store.minOrderAmount != null ? t('store.minOrder', { amount: formatCurrency(store.minOrderAmount) }) : null} />
      <Row icon="navigate-circle-outline" value={store.serviceRadiusMetres ? t('store.radius', { radius: formatDistance(store.serviceRadiusMetres) }) : null} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  icon: { marginTop: 2, marginRight: spacing.md },
  flex: { flex: 1 },
});

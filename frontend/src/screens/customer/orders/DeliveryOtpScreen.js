// Full-screen delivery code (F9) – easy to show the partner at the door (also the target of a
// "partner is arriving" notification in F11). params: { orderId }
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, EmptyState, Header, Screen, Skeleton } from '../../../components/common';
import DeliveryCodeCard from '../../../components/order/DeliveryCodeCard';
import { showsDeliveryCode, useOrder } from '../../../hooks/useOrders';
import { colors, radius, spacing } from '../../../theme';

export default function DeliveryOtpScreen({ navigation, route }) {
  const { orderId } = route.params || {};
  const { t } = useTranslation();
  const order = useOrder(orderId);
  const o = order.data;
  const showing = o && showsDeliveryCode(o.status, o.fulfilment);

  return (
    <Screen>
      <Header title={t('track.code.title')} back />
      {order.isLoading ? (
        <Skeleton height={200} borderRadius={radius.lg} />
      ) : showing ? (
        <View>
          <AppText variant="body" color={colors.textSecondary} style={styles.intro}>
            {t('track.code.fullHint', { name: o.delivery?.partnerName ?? '' })}
          </AppText>
          <DeliveryCodeCard orderId={o.id} status={o.status} fulfilment={o.fulfilment} large />
        </View>
      ) : (
        <EmptyState icon="shield-checkmark-outline" title={t('track.code.notYet')} body="" actionLabel={t('track.viewDetails')} onAction={() => navigation.replace('OrderDetails', { orderId })} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ intro: { marginBottom: spacing.lg } });

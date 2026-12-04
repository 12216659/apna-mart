import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import Skeleton from '../common/Skeleton';
import { useToast } from '../common/Toast';
import { OnBrandContext } from '../common/layoutContext';
import { showsDeliveryCode, showsPickupCode, useDeliveryCode, usePickupCode, useRegenerateDeliveryCode, useRegeneratePickupCode } from '../../hooks/useOrders';
import { errorMessage } from '../../utils/errorMessage';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * The customer's order OTP, only in the customer's app. Two separate OTPs, picked by `fulfilment`:
 * - delivery: generated when the order is placed; the partner types it at the door;
 * - pickup ("STORE PICKUP OTP"): the shopkeeper types it at the counter before handing over.
 * The backend verifies both. Handles expired / locked codes with "Get a new OTP". `large` = full-screen.
 */
export default function DeliveryCodeCard({ orderId, status, fulfilment = 'delivery', large = false, testID: testIDProp }) {
  const { t } = useTranslation();
  const toast = useToast();
  const isPickup = fulfilment === 'pickup';
  const testID = testIDProp || (isPickup ? 'pickup-code' : 'delivery-code');
  const deliveryCode = useDeliveryCode(orderId, status, fulfilment);
  const pickupCode = usePickupCode(orderId, status, fulfilment);
  const deliveryRegen = useRegenerateDeliveryCode(orderId);
  const pickupRegen = useRegeneratePickupCode(orderId);
  if (!(isPickup ? showsPickupCode(status, fulfilment) : showsDeliveryCode(status, fulfilment))) return null;

  const code = isPickup ? pickupCode : deliveryCode;
  const regen = isPickup ? pickupRegen : deliveryRegen;
  const d = code.data;
  const digits = String(d?.code || '').split('');
  const verified = Boolean(d?.verified);
  const blocked = d && !d.code && !verified; // expired or locked
  const renew = async () => {
    try {
      await regen.mutateAsync();
      toast.show(t('track.code.renewed'), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <OnBrandContext.Provider value>
      <View style={[styles.card, shadows.soft, large && styles.large]} testID={testID}>
        <View style={styles.head}>
          <View style={styles.badge}>
            <Ionicons name={isPickup ? 'storefront' : 'shield-checkmark'} size={16} color={colors.textOnPrimary} />
          </View>
          <AppText variant="label" weight="extrabold" color={colors.textOnPrimary} style={styles.flex}>
            {t(isPickup ? 'track.pickupCode.title' : 'track.code.title')}
          </AppText>
        </View>

        {code.isLoading ? (
          <Skeleton height={large ? 76 : 56} borderRadius={radius.md} style={styles.gap} />
        ) : code.error ? (
          <AppText variant="bodySm" color={colors.onPrimaryMuted} style={styles.gap}>
            {t('track.code.unavailable')}
          </AppText>
        ) : verified ? (
          <View style={[styles.row, styles.gap]} testID={`${testID}-verified`}>
            <Ionicons name="checkmark-circle" size={22} color={colors.textOnPrimary} />
            <AppText variant="bodyMedium" weight="bold" color={colors.textOnPrimary} style={styles.flex}>
              {t('track.pickupCode.verified')}
            </AppText>
          </View>
        ) : blocked ? (
          <View style={styles.gap}>
            <AppText variant="bodyMedium" color={colors.textOnPrimary}>
              {d.locked ? t('track.code.locked') : t('track.code.expired')}
            </AppText>
            {d.canRegenerate ? (
              <Button
                title={t('track.code.renew')}
                icon="refresh"
                variant="secondary"
                size="sm"
                fullWidth={false}
                loading={regen.isPending}
                onPress={renew}
                style={styles.gapSm}
                testID="delivery-code-renew"
              />
            ) : null}
          </View>
        ) : (
          <View style={styles.digits} accessible accessibilityLabel={t('track.code.a11y', { code: digits.join(' ') })} testID={`${testID}-digits`}>
            {digits.map((n, i) => (
              <View key={`${n}-${i}`} style={[styles.digit, large && styles.digitLarge]}>
                <AppText variant={large ? 'display' : 'h1'} color={colors.primaryDark}>
                  {n}
                </AppText>
              </View>
            ))}
          </View>
        )}

        {verified ? null : (
          <AppText variant="bodySm" weight="semibold" color={colors.textOnPrimary} style={styles.gap}>
            {t(isPickup ? 'track.pickupCode.hint' : 'track.code.hint')}
          </AppText>
        )}
        {d?.code && d.attemptsLeft != null && d.attemptsLeft < 5 ? (
          <AppText variant="caption" weight="bold" color={colors.accent} style={styles.gapXs}>
            {t(isPickup ? 'track.pickupCode.triesLeft' : 'track.code.triesLeft', { count: d.attemptsLeft })}
          </AppText>
        ) : null}
      </View>
    </OnBrandContext.Provider>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.headerTop, borderRadius: radius.xl, padding: spacing.lg },
  large: { padding: spacing.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.glass, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  digits: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  digit: { width: 52, height: 60, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  digitLarge: { width: 64, height: 76 },
  gap: { marginTop: spacing.md },
  gapSm: { marginTop: spacing.sm, alignSelf: 'flex-start' },
  gapXs: { marginTop: spacing.xs },
});

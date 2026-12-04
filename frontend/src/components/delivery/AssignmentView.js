// One delivery from the partner's side (F8): steps (to store → to customer → delivered),
// destination preview map + "Open in Maps" (turn-by-turn in the phone's maps app until a routing
// provider is configured), pickup confirmation, cash to collect, and the customer's delivery code.
// Shows only the actions the backend lists in `allowedActions`.
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import BottomSheet from '../common/BottomSheet';
import Button from '../common/Button';
import Card from '../common/Card';
import Chip from '../common/Chip';
import ConfirmDialog from '../common/ConfirmDialog';
import InlineAlert from '../common/InlineAlert';
import Input from '../common/Input';
import OtpInput from '../common/OtpInput';
import SectionHeader from '../common/SectionHeader';
import { useToast } from '../common/Toast';
import AppMap from '../map/AppMap';
import CenterPin from '../map/CenterPin';
import { useDeliveryMutations } from '../../hooks/useDelivery';
import { releaseReasons } from '../../validation/deliverySchemas';
import { formatAddress } from '../../utils/address';
import { errorMessage } from '../../utils/errorMessage';
import { formatCurrency } from '../../utils/format';
import { colors, spacing } from '../../theme';

export const DELIVERY_OTP_LENGTH = 4;
const STEPS = ['to_store', 'to_customer', 'delivered'];

/** Directions in the phone's maps app (the user leaves the app; nothing else is sent). */
export function mapsUrl({ latitude, longitude }, os = Platform.OS) {
  if (os === 'ios') return `maps://?daddr=${latitude},${longitude}&dirflg=d`;
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

function Stepper({ step }) {
  const { t } = useTranslation();
  const at = STEPS.indexOf(step);
  return (
    <View style={styles.stepper} accessibilityRole="progressbar" accessibilityLabel={t(`rider.steps.${step}`, { defaultValue: step })}>
      {STEPS.map((s, i) => (
        <View key={s} style={styles.stepItem}>
          <View style={[styles.dot, i <= at && styles.dotDone]}>
            {i < at ? <Ionicons name="checkmark" size={12} color={colors.textOnPrimary} /> : <AppText variant="micro" color={i <= at ? colors.textOnPrimary : colors.textSecondary}>{i + 1}</AppText>}
          </View>
          <AppText variant="micro" color={i <= at ? colors.textPrimary : colors.textSecondary} numberOfLines={2} align="center">
            {t(`rider.steps.short.${s}`)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function Destination({ title, name, address, point, onNavigate }) {
  const { t } = useTranslation();
  const hasPoint = Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude);
  return (
    <Card padded={false} style={styles.dest}>
      {hasPoint ? (
        // View-only preview: touches are ignored so the pin always marks the destination.
        <View style={styles.map} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppMap key={`${point.latitude},${point.longitude}`} initialCenter={point} initialZoom={16} />
          <CenterPin />
        </View>
      ) : null}
      <View style={styles.destBody}>
        <AppText variant="caption" color={colors.textSecondary}>
          {title}
        </AppText>
        <AppText variant="h3">{name}</AppText>
        <AppText variant="bodySm" color={colors.textSecondary}>
          {address}
        </AppText>
        {hasPoint ? <Button title={t('rider.nav.openMaps')} icon="navigate" variant="secondary" size="sm" fullWidth={false} onPress={onNavigate} style={styles.gapMd} testID="rider-open-maps" /> : null}
      </View>
    </Card>
  );
}

export default function AssignmentView({ assignment: a, onDelivered, onReleased }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { pickup, release, deliver } = useDeliveryMutations();
  const [confirmPickup, setConfirmPickup] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [reasonKey, setReasonKey] = useState(null);
  const [otherReason, setOtherReason] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [locked, setLocked] = useState(false);

  const open = async (point) => {
    try {
      await Linking.openURL(mapsUrl(point));
    } catch {
      toast.show(t('rider.nav.noMapsApp'), 'error');
    }
  };

  const doPickup = async () => {
    setConfirmPickup(false);
    try {
      await pickup.mutateAsync(a.orderId);
      toast.show(t('rider.pickup.done'), 'success');
    } catch (e) {
      toast.show(e?.code === 'INVALID_TRANSITION' ? t('shop.order.changed') : errorMessage(e, t), 'error');
    }
  };

  const reason = reasonKey === 'other' ? otherReason.trim() : reasonKey ? t(`rider.release.reasons.${reasonKey}`) : '';
  const doRelease = async () => {
    try {
      await release.mutateAsync({ orderId: a.orderId, reason });
      setReleaseOpen(false);
      toast.show(t('rider.release.done'), 'info');
      onReleased?.();
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const doDeliver = async () => {
    setCodeError('');
    try {
      const done = await deliver.mutateAsync({ orderId: a.orderId, otp: code });
      onDelivered?.(done);
    } catch (e) {
      setCode('');
      // Any failure (wrong / expired code, no network) leaves the order exactly as it was.
      if (e?.code === 'OTP_INVALID') setCodeError(t('rider.otp.wrong', { count: e.details?.attemptsLeft ?? 0 }));
      else if (e?.code === 'OTP_ATTEMPTS_EXCEEDED') {
        setLocked(true);
        setCodeError(t('rider.otp.locked'));
      } else if (e?.code === 'OTP_EXPIRED') setCodeError(t('rider.otp.expired'));
      else if (e?.code === 'OTP_ALREADY_USED' || e?.code === 'INVALID_TRANSITION') setCodeError(t('shop.order.changed'));
      else setCodeError(errorMessage(e, t));
    }
  };

  const can = (x) => a.allowedActions.includes(x);
  const atStore = a.step === 'to_store';
  const toCustomer = a.step === 'to_customer';

  return (
    <View>
      <Stepper step={a.step} />

      {atStore ? (
        <Destination title={t('rider.nav.pickupFrom')} name={a.store.name} address={a.store.address} point={a.store} onNavigate={() => open(a.store)} />
      ) : (
        <Destination
          title={t('rider.nav.deliverTo')}
          name={a.customer.name}
          address={a.customer.address ? formatAddress(a.customer.address) : ''}
          point={toCustomer ? a.customer : null}
          onNavigate={() => open(a.customer)}
        />
      )}

      {a.cashToCollect > 0 && a.step !== 'delivered' ? (
        <InlineAlert tone="warning" message={t('rider.cash.collect', { amount: formatCurrency(a.cashToCollect), method: a.paymentLabel })} style={styles.gapMd} />
      ) : null}

      {toCustomer && a.customer.instructions ? (
        <Card style={styles.gapMd}>
          <AppText variant="label" color={colors.textSecondary}>
            {t('shop.order.customerNote')}
          </AppText>
          <AppText variant="bodySm">{a.customer.instructions}</AppText>
        </Card>
      ) : null}

      <SectionHeader title={t('rider.items', { count: a.itemCount })} />
      <Card padded={false}>
        {a.items.map((it, i) => (
          <View key={`${it.name}-${i}`} style={[styles.itemRow, i > 0 && styles.divider]}>
            <AppText variant="bodyMedium" style={styles.flex}>
              {it.name}
              <AppText variant="caption" color={colors.textSecondary}>{`  ${it.unitLabel}`}</AppText>
            </AppText>
            <AppText variant="h3">{`× ${it.quantity}`}</AppText>
          </View>
        ))}
      </Card>

      {can('pickup') ? (
        <View style={styles.actions}>
          <AppText variant="caption" color={colors.textSecondary}>
            {t('rider.pickup.hint')}
          </AppText>
          <Button title={t('rider.pickup.confirm')} icon="bag-check-outline" onPress={() => setConfirmPickup(true)} loading={pickup.isPending} testID="rider-pickup" />
          {can('release') ? <Button title={t('rider.release.cta')} variant="ghost" onPress={() => setReleaseOpen(true)} testID="rider-release" /> : null}
        </View>
      ) : null}

      {can('deliver') ? (
        <Card elevated style={styles.otpCard}>
          <AppText variant="h3">{t('rider.otp.title')}</AppText>
          <AppText variant="bodySm" color={colors.textSecondary} style={styles.gapXs}>
            {t('rider.otp.body', { name: a.customer.name })}
          </AppText>
          <View style={styles.gapMd}>
            <OtpInput value={code} onChange={(v) => (setCodeError(''), setCode(v))} length={DELIVERY_OTP_LENGTH} error={codeError || undefined} accessibilityLabel={t('rider.otp.title')} testID="rider-otp" />
          </View>
          <Button
            title={t('rider.otp.complete')}
            onPress={doDeliver}
            disabled={code.length !== DELIVERY_OTP_LENGTH || locked}
            loading={deliver.isPending}
            style={styles.gapMd}
            testID="rider-deliver"
          />
        </Card>
      ) : null}

      <ConfirmDialog
        visible={confirmPickup}
        title={t('rider.pickup.confirmTitle')}
        message={t('rider.pickup.confirmBody', { count: a.itemCount, store: a.store.name })}
        confirmLabel={t('rider.pickup.confirm')}
        onCancel={() => setConfirmPickup(false)}
        onConfirm={doPickup}
      />

      <BottomSheet
        visible={releaseOpen}
        onClose={() => setReleaseOpen(false)}
        title={t('rider.release.title')}
        footer={<Button title={t('rider.release.confirm')} variant="danger" disabled={reason.length < 3} loading={release.isPending} onPress={doRelease} testID="rider-release-confirm" />}
      >
        <AppText variant="bodySm" color={colors.textSecondary}>
          {t('rider.release.body')}
        </AppText>
        <View style={styles.reasons}>
          {[...releaseReasons, 'other'].map((k) => (
            <Chip key={k} label={t(`rider.release.reasons.${k}`)} selected={reasonKey === k} onPress={() => setReasonKey(k)} />
          ))}
        </View>
        {reasonKey === 'other' ? <Input value={otherReason} onChangeText={setOtherReason} placeholder={t('shop.order.reasonPlaceholder')} maxLength={200} /> : null}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapXs: { marginTop: spacing.xs },
  gapMd: { marginTop: spacing.md },
  stepper: { flexDirection: 'row', marginBottom: spacing.lg },
  stepItem: { flex: 1, alignItems: 'center', gap: spacing.xs },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
  dotDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  dest: { overflow: 'hidden' },
  map: { height: 170, backgroundColor: colors.surfaceMuted },
  destBody: { padding: spacing.lg },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  actions: { gap: spacing.sm, marginTop: spacing.xl },
  otpCard: { marginTop: spacing.xl },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.lg },
});

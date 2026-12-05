// Checkout (F6): delivery/pickup, delivery address (eligibility per address from the backend,
// inside THIS store's service range), instructions, payment (COD), server bill, and Place Order.
// Place Order is idempotent: one Idempotency-Key per attempt, reused on every retry, button
// disabled while in flight – so a timeout + retry can never create a second order.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Chip, EmptyState, ErrorState, Header, InlineAlert, Input, Screen, SectionHeader, Skeleton, useToast } from '../../../components/common';
import PriceBreakdown from '../../../components/order/PriceBreakdown';
import DeliveryMethodSelector from '../../../components/store/DeliveryMethodSelector';
import { useCart } from '../../../context/CartContext';
import { useLocation } from '../../../context/LocationContext';
import { useCheckoutPreview, usePlaceOrder } from '../../../hooks/useOrders';
import { fulfilmentOptionsFrom } from '../cart/CartScreen';
import { ADDRESS_ICONS, formatAddress } from '../../../utils/address';
import { errorMessage } from '../../../utils/errorMessage';
import { formatCurrency, formatDistance } from '../../../utils/format';
import { colors, radius, shadows, spacing } from '../../../theme';

const MAX_INSTRUCTIONS = 200;
const RETRYABLE = ['NETWORK_ERROR', 'TIMEOUT', 'SERVER_ERROR'];
const REFRESH_CODES = ['PRICE_CHANGED', 'STORE_CLOSED', 'STORE_OUT_OF_RANGE', 'STORE_UNAVAILABLE', 'ITEM_UNAVAILABLE', 'BELOW_MINIMUM', 'ADDRESS_OUT_OF_RANGE', 'ADDRESS_REQUIRED', 'OUT_OF_STOCK', 'QUANTITY_UNAVAILABLE'];

/** Preferred delivery address: the one being shopped from, else default, else first eligible. */
export function pickAddressId(addresses = [], preferredId) {
  const eligible = addresses.filter((a) => a.eligible);
  return (eligible.find((a) => a.id === preferredId) || eligible.find((a) => a.isDefault) || eligible[0])?.id ?? null;
}

function Radio({ selected, disabled }) {
  return <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={disabled ? colors.border : selected ? colors.primary : colors.textSecondary} />;
}

function AddressOption({ address, selected, onPress, storeName }) {
  const { t } = useTranslation();
  const disabled = !address.eligible;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={`${t(`address.types.${address.type}`)}, ${formatAddress(address)}`}
      style={[styles.option, selected && styles.optionSelected, disabled && styles.optionDisabled]}
    >
      <Ionicons name={ADDRESS_ICONS[address.type] || 'location-outline'} size={20} color={disabled ? colors.textSecondary : colors.primary} />
      <View style={styles.flex}>
        <AppText variant="bodyMedium">{t(`address.types.${address.type}`)}</AppText>
        <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
          {formatAddress(address)}
        </AppText>
        {disabled ? (
          <Chip label={t('checkout.addressTooFar', { store: storeName })} tone="accent" icon="information-circle-outline" style={styles.chip} />
        ) : address.distanceMetres != null ? (
          <AppText variant="caption" color={colors.primaryDark} style={styles.gapXs}>
            {t('checkout.fromStore', {
              distance: formatDistance(address.distanceMetres),
            })}
          </AppText>
        ) : null}
      </View>
      <Radio selected={selected} disabled={disabled} />
    </Pressable>
  );
}

export default function CheckoutScreen({ navigation }) {
  const { t } = useTranslation();
  const toast = useToast();
  const cartState = useCart();
  const { selected: shoppingAt } = useLocation();
  const [chosenAddressId, setAddressId] = useState(null); // the shopper's own pick, if any
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [instructions, setInstructions] = useState('');
  const [failure, setFailure] = useState(null); // { kind: 'retry' | 'changed' | 'other', message, request? }
  const [lastPreview, setLastPreview] = useState(null);
  const fulfilment = cartState.cart.fulfilment;
  // Effective address: the shopper's pick while it is eligible, else a suggested eligible one.
  const known = lastPreview?.addresses;
  const pickStillOk = known?.some((a) => a.id === chosenAddressId && a.eligible);
  const addressId = pickStillOk ? chosenAddressId : pickAddressId(known, shoppingAt?.addressId);
  const preview = useCheckoutPreview({
    fulfilment,
    addressId: fulfilment === 'delivery' ? addressId : undefined,
  });
  const p = preview.data;
  if (p && p !== lastPreview) setLastPreview(p); // adjust state during render (React-approved pattern)
  const { place, placing } = usePlaceOrder();

  // Coming back from address management: re-check eligibility.
  const { refetch } = preview;
  useEffect(() => navigation.addListener('focus', () => refetch()), [navigation, refetch]);

  // `req` is passed again on a retry so the same body (and therefore the same key) is sent.
  const submit = async (req) => {
    setFailure(null);
    try {
      const order = await place(req);
      if (!order) return; // a request is already in flight
      navigation.reset({
        index: 1,
        routes: [
          { name: 'CustomerTabs' },
          {
            name: 'OrderConfirmation',
            params: { orderId: order.id, justPlaced: true },
          },
        ],
      });
    } catch (e) {
      if (RETRYABLE.includes(e?.code)) {
        setFailure({
          kind: 'retry',
          message: t('checkout.retryBody'),
          request: req,
        });
      } else if (REFRESH_CODES.includes(e?.code)) {
        setFailure({
          kind: 'changed',
          message: e.code === 'PRICE_CHANGED' ? t('checkout.priceChanged') : e.message || errorMessage(e, t),
        });
        preview.refetch();
        cartState.refresh().catch(() => {});
      } else if (e?.code === 'CART_EMPTY') {
        cartState.refresh().catch(() => {});
      } else {
        setFailure({ kind: 'other', message: errorMessage(e, t) });
      }
    }
  };

  // After an unconfirmed attempt keep the screen (and its retry) even if the cart reloads empty:
  // the retry with the same key returns the order if it was in fact created.
  if (!cartState.itemCount && !placing && failure?.kind !== 'retry') {
    return (
      <Screen>
        <Header title={t('checkout.title')} back />
        <EmptyState
          icon="cart-outline"
          title={t('cart.emptyTitle')}
          body={t('cart.emptyBody')}
          actionLabel={t('product.browseStores')}
          onAction={() => navigation.navigate('CustomerTabs', { screen: 'StoresTab' })}
        />
      </Screen>
    );
  }

  if (!p) {
    return (
      <Screen>
        <Header title={t('checkout.title')} back />
        {failure?.kind === 'retry' ? (
          <View>
            <InlineAlert tone="info" message={failure.message} />
            <Button title={t('common.retry')} loading={placing} onPress={() => submit(failure.request)} style={styles.gapLg} testID="checkout-retry" />
          </View>
        ) : preview.error ? (
          <ErrorState error={preview.error} onRetry={preview.refetch} />
        ) : (
          <View>
            <Skeleton height={90} borderRadius={radius.lg} />
            <Skeleton height={120} borderRadius={radius.lg} style={styles.gapLg} />
            <Skeleton height={100} borderRadius={radius.lg} style={styles.gapLg} />
          </View>
        )}
      </Screen>
    );
  }

  const isDelivery = p.fulfilment === 'delivery';
  const blockers = p.blockers || [];
  const tooLong = instructions.trim().length > MAX_INSTRUCTIONS;
  const canPlace = p.canPlace && !tooLong && !preview.isFetching && Boolean(paymentMethod);

  const changeFulfilment = async (m) => {
    setFailure(null);
    try {
      await cartState.setFulfilment(m);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  return (
    <Screen padded={false}>
      <Header title={t('checkout.title')} back />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <Card elevated>
            <AppText variant="caption" color={colors.textSecondary}>
              {t('cart.from')}
            </AppText>
            <AppText variant="h3">{p.store.name}</AppText>
            <Pressable onPress={() => navigation.navigate('Cart')} accessibilityRole="link" style={styles.gapXs}>
              <AppText variant="label" color={colors.primary}>
                {t('checkout.itemsEdit', { count: p.itemCount })}
              </AppText>
            </Pressable>
          </Card>

          <SectionHeader title={t('store.fulfilment')} />
          <DeliveryMethodSelector options={fulfilmentOptionsFrom(p, t)} value={p.fulfilment} onChange={changeFulfilment} />

          {isDelivery ? (
            <>
              <SectionHeader title={t('checkout.deliverTo')} actionLabel={t('checkout.manageAddresses')} onAction={() => navigation.navigate('AddressList')} />
              {p.addresses.length ? (
                <View accessibilityRole="radiogroup" style={styles.options}>
                  {p.addresses.map((a) => (
                    <AddressOption key={a.id} address={a} storeName={p.store.name} selected={a.id === addressId} onPress={() => (setFailure(null), setAddressId(a.id))} />
                  ))}
                </View>
              ) : (
                <InlineAlert tone="info" message={t('checkout.noAddresses')} />
              )}
              {p.addresses.length && !p.addresses.some((a) => a.eligible) ? (
                <InlineAlert
                  tone="warning"
                  message={t('checkout.noEligibleAddress', {
                    store: p.store.name,
                  })}
                  style={styles.gapMd}
                />
              ) : null}
              <Button title={t('checkout.addAddress')} variant="ghost" icon="add" fullWidth={false} onPress={() => navigation.navigate('AddressList')} style={styles.addAddress} />
            </>
          ) : (
            <>
              <SectionHeader title={t('checkout.pickupFrom')} />
              <Card>
                <AppText variant="bodyMedium">{p.store.name}</AppText>
                <AppText variant="bodySm" color={colors.textSecondary} style={styles.gapXs}>
                  {p.pickup?.storeAddress}
                </AppText>
                {p.pickup?.instructions ? (
                  <>
                    <AppText variant="label" color={colors.textSecondary} style={styles.gapMd}>
                      {t('store.pickupInstructions')}
                    </AppText>
                    <AppText variant="bodySm">{p.pickup.instructions}</AppText>
                  </>
                ) : null}
              </Card>
            </>
          )}

          <SectionHeader title={t('checkout.instructions')} />
          <Input
            value={instructions}
            onChangeText={(v) => (setFailure(null), setInstructions(v))}
            placeholder={isDelivery ? t('checkout.instructionsHintDelivery') : t('checkout.instructionsHintPickup')}
            multiline
            maxLength={MAX_INSTRUCTIONS + 20}
            error={tooLong ? t('checkout.instructionsTooLong', { max: MAX_INSTRUCTIONS }) : null}
            hint={`${instructions.trim().length}/${MAX_INSTRUCTIONS}`}
            testID="checkout-instructions"
          />

          <SectionHeader title={t('checkout.payment')} />
          <View accessibilityRole="radiogroup" style={styles.options}>
            {p.paymentMethods.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => (setFailure(null), setPaymentMethod(m.id))}
                disabled={!m.available}
                accessibilityRole="radio"
                accessibilityState={{
                  selected: paymentMethod === m.id,
                  disabled: !m.available,
                }}
                style={[styles.option, paymentMethod === m.id && styles.optionSelected]}
              >
                <Ionicons name="cash-outline" size={20} color={colors.primary} />
                <View style={styles.flex}>
                  <AppText variant="bodyMedium">{m.label}</AppText>
                  {m.description ? (
                    <AppText variant="caption" color={colors.textSecondary}>
                      {m.description}
                    </AppText>
                  ) : null}
                </View>
                <Radio selected={paymentMethod === m.id} disabled={!m.available} />
              </Pressable>
            ))}
          </View>

          <SectionHeader title={t('checkout.bill')} />
          <Card>
            <PriceBreakdown lines={p.priceLines} total={p.total} totalLabel={t('checkout.toPay')} />
          </Card>

          {blockers
            .filter((b) => !(b.code === 'ADDRESS_REQUIRED' && !p.addresses.length))
            .map((b) => (
              <InlineAlert key={b.code} tone="warning" message={b.message} style={styles.gapMd} />
            ))}
          {failure ? <InlineAlert tone={failure.kind === 'retry' ? 'info' : 'danger'} message={failure.message} style={styles.gapMd} /> : null}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.barWrap}>
        <View style={styles.bar}>
          <View style={styles.flex}>
            <AppText variant="caption" color={colors.textSecondary}>
              {t('checkout.toPay')}
            </AppText>
            <AppText variant="h2">{formatCurrency(p.total)}</AppText>
          </View>
          <Button
            title={failure?.kind === 'retry' ? t('common.retry') : t('checkout.placeOrder')}
            fullWidth={false}
            loading={placing}
            disabled={!canPlace || placing}
            onPress={() =>
              failure?.kind === 'retry'
                ? submit(failure.request)
                : submit({
                    fulfilment: p.fulfilment,
                    addressId: isDelivery ? addressId : null,
                    paymentMethod,
                    instructions: instructions.trim(),
                    expectedTotal: p.total,
                  })
            }
            testID="checkout-place"
          />
        </View>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: spacing.screen },
  content: {
    paddingHorizontal: spacing.screen,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  scroll: { paddingBottom: 140 },
  flex: { flex: 1 },
  gapXs: { marginTop: spacing.xs },
  gapMd: { marginTop: spacing.md },
  gapLg: { marginTop: spacing.lg },
  options: { gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  optionSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  optionDisabled: { opacity: 0.75 },
  chip: { alignSelf: 'flex-start', marginTop: spacing.xs },
  addAddress: { alignSelf: 'flex-start', marginTop: spacing.sm },
  barWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.screen,
    backgroundColor: colors.background,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...shadows.raised,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
});

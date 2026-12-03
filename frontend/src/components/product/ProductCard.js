import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import ImageWithFallback from '../common/ImageWithFallback';
import QuantityStepper from './QuantityStepper';
import { formatCurrency } from '../../utils/format';
import { colors, pastelFor, radius, shadows, spacing } from '../../theme';

/**
 * Store product grid card. All values (price, unit, stock, quantity in cart) come from the backend.
 * Shows "Add" when not in cart, a stepper when it is, and is disabled when out of stock.
 */
export default function ProductCard({
  id,
  name,
  unitLabel,
  imageUrl,
  price,
  mrp,
  outOfStock = false,
  addDisabled = false,
  maxQuantity,
  quantityInCart = 0,
  busy = false,
  onPress,
  onAdd,
  onIncrement,
  onDecrement,
}) {
  const { t } = useTranslation();
  return (
    <View style={[styles.card, shadows.card]}>
      {/* Info area and action are siblings: nested buttons are invalid on web and confuse screen readers. */}
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={name} style={({ pressed }) => pressed && styles.pressed}>
      <View style={[styles.imgBox, { backgroundColor: pastelFor(id) }]}>
        <ImageWithFallback uri={imageUrl} style={[styles.img, outOfStock && styles.dim]} fallbackIcon="basket-outline" />
        {outOfStock ? (
          <View style={styles.oos}>
            <AppText variant="micro" color={colors.textOnPrimary}>
              {t('product.outOfStock')}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="bodyMedium" numberOfLines={2} style={styles.name}>
        {name}
      </AppText>
      {unitLabel ? (
        <AppText variant="caption" color={colors.textSecondary}>
          {unitLabel}
        </AppText>
      ) : null}
      <View style={styles.bottom}>
        <View style={styles.prices}>
          <AppText variant="h3">{formatCurrency(price)}</AppText>
          {mrp != null && Number(mrp) > Number(price) ? (
            <AppText variant="caption" color={colors.textSecondary} style={styles.mrp}>
              {formatCurrency(mrp)}
            </AppText>
          ) : null}
        </View>
      </View>
      </Pressable>
      <View style={styles.action}>
        {quantityInCart > 0 ? (
          <QuantityStepper value={quantityInCart} max={maxQuantity} busy={busy} size="sm" onIncrement={onIncrement} onDecrement={onDecrement} />
        ) : (
          <Button
            title={t('product.add')}
            icon="add"
            size="sm"
            variant="secondary"
            disabled={outOfStock || addDisabled}
            loading={busy}
            onPress={onAdd}
            accessibilityLabel={t('product.addNamed', { name })}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.sm, flex: 1 },
  pressed: { opacity: 0.85 },
  imgBox: { borderRadius: radius.md, aspectRatio: 1.15, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  img: { width: '75%', height: '75%' },
  dim: { opacity: 0.4 },
  oos: { position: 'absolute', bottom: spacing.sm, backgroundColor: colors.dark, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  name: { minHeight: 40 },
  bottom: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  prices: { flexDirection: 'row', alignItems: 'baseline', flex: 1 },
  mrp: { textDecorationLine: 'line-through', marginLeft: spacing.xs },
  action: { marginTop: spacing.sm },
});

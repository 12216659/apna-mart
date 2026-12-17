import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import ImageWithFallback from '../common/ImageWithFallback';
import QuantityStepper from './QuantityStepper';
import { discountPercent, formatCurrency } from '../../utils/format';
import { hasHigherPrices } from '../../utils/sizes';
import { colors, radius, spacing } from '../../theme';

/**
 * Product card (identity v3, quick-commerce rail/grid card): a soft neutral photo well with an
 * orange "x% OFF" tag and the pack size, an outlined green ADD button (or stepper) overlapping
 * the well's bottom-right corner, then price + struck MRP, the name and (optionally) the store.
 * Price, MRP, stock and quantity in cart all come from the backend; the % is display-only.
 * `variants`: the sizes of a product sold in several; the tag then says how many, the price "from …".
 */
export default function ProductCard({
  id: _id,
  name,
  unitLabel: ownUnit,
  imageUrl,
  price,
  mrp,
  storeName,
  outOfStock = false,
  addDisabled = false,
  maxQuantity: ownMax,
  variants = [],
  quantityInCart = 0,
  busy = false,
  onPress,
  onAdd,
  onIncrement,
  onDecrement,
  compact = false, // fixed-width card for horizontal rails
  width, // optional rail width override (e.g. three-up rails)
}) {
  const { t } = useTranslation();
  const off = discountPercent(price, mrp);
  const disabled = outOfStock || addDisabled;
  const several = variants.length > 0;
  const unitLabel = several ? t('product.sizesCount', { count: variants.length }) : ownUnit;
  const maxQuantity = several ? undefined : ownMax; // + opens the size sheet, where each size has its limit
  const priceText = hasHigherPrices({ variants, price }) ? t('product.from', { price: formatCurrency(price) }) : formatCurrency(price);
  const sizing = compact ? [styles.compact, width ? { width } : null] : styles.fill;
  return (
    <View style={[styles.card, sizing]}>
      {/* Image and action are siblings (nested buttons are invalid on web). ADD overlaps the well's edge. */}
      <View style={styles.imgWrap}>
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}, ${unitLabel || ''}, ${priceText}`} style={({ pressed }) => pressed && styles.pressed}>
          {/* aspectRatio lives on an inner View: on web it collapses when set on the Pressable itself. */}
          <View style={styles.imgBox}>
            <ImageWithFallback uri={imageUrl} style={[styles.img, outOfStock && styles.dim]} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
            {off > 0 && !outOfStock ? (
              <View style={styles.offTag}>
                <AppText variant="micro" weight="extrabold" color={colors.textPrimary}>
                  {t('product.offTag', { percent: off })}
                </AppText>
              </View>
            ) : null}
            {outOfStock ? (
              <View style={styles.oos}>
                <AppText variant="micro" color={colors.textOnPrimary}>
                  {t('product.outOfStock')}
                </AppText>
              </View>
            ) : unitLabel ? (
              <View style={styles.unit}>
                <AppText variant="micro" weight="semibold" color={colors.textSecondary} numberOfLines={1}>
                  {unitLabel}
                </AppText>
              </View>
            ) : null}
          </View>
        </Pressable>
        <View style={styles.action}>
          {quantityInCart > 0 ? (
            <QuantityStepper value={quantityInCart} max={maxQuantity} busy={busy} size="sm" onIncrement={onIncrement} onDecrement={onDecrement} />
          ) : (
            <Pressable
              onPress={onAdd}
              disabled={disabled || busy}
              accessibilityRole="button"
              accessibilityLabel={t('product.addNamed', { name })}
              accessibilityState={{ disabled: disabled || busy, busy }}
              hitSlop={6}
              style={({ pressed }) => [styles.add, disabled && styles.addDisabled, pressed && styles.addPressed]}
            >
              <AppText variant="label" weight="extrabold" color={disabled ? colors.textMuted : colors.primary}>
                {busy ? '…' : t('product.addCaps')}
              </AppText>
            </Pressable>
          )}
        </View>
      </View>
      {/* Text repeats the image's action for a bigger tap area; hidden from screen readers (already announced). */}
      <Pressable onPress={onPress} accessible={false} importantForAccessibility="no-hide-descendants" style={styles.body}>
        <View style={styles.prices}>
          <AppText variant="price">{priceText}</AppText>
          {mrp != null && Number(mrp) > Number(price) ? (
            <AppText variant="caption" color={colors.textMuted} style={styles.mrp}>
              {formatCurrency(mrp)}
            </AppText>
          ) : null}
        </View>
        <AppText variant="bodySm" weight="semibold" numberOfLines={2} style={styles.name}>
          {name}
        </AppText>
        {storeName ? (
          <AppText variant="micro" weight="semibold" color={colors.primary} numberOfLines={1} style={styles.store}>
            {storeName}
          </AppText>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 6,
  },
  fill: { flex: 1 }, // grid cells
  // Rails: fixed width and no flex (react-native-web collapses `flex: 0` + width to the padding).
  compact: { width: 132 },
  pressed: { opacity: 0.85 },
  imgBox: {
    width: '100%',
    borderRadius: radius.md,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.imageWell,
    overflow: 'hidden',
  },
  img: { width: '80%', height: '80%' },
  dim: { opacity: 0.4 },
  offTag: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: colors.accent,
    borderBottomRightRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  unit: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    maxWidth: '55%',
    backgroundColor: colors.glass,
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  oos: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: colors.dark,
    borderRadius: radius.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  body: { marginTop: spacing.sm + 2, paddingHorizontal: 2 },
  prices: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  mrp: { textDecorationLine: 'line-through', marginLeft: spacing.xs },
  name: { minHeight: 36, marginTop: 2, color: colors.textPrimary },
  store: { marginTop: 2 },
  imgWrap: { position: 'relative' },
  action: { position: 'absolute', right: 4, bottom: -12 },
  add: {
    minWidth: 60,
    height: 30,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPressed: { backgroundColor: colors.primaryTint },
  addDisabled: {
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
});

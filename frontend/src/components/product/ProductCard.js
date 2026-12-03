import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import ImageWithFallback from '../common/ImageWithFallback';
import QuantityStepper from './QuantityStepper';
import { discountPercent, formatCurrency } from '../../utils/format';
import { colors, pastelFor, radius, spacing } from '../../theme';

/**
 * Product grid card (identity v2, quick-commerce layout): pastel image with an "x% OFF" tag,
 * an outlined ADD button (or stepper) overlapping the image's bottom-right corner, then pack
 * size, name and price. Price, stock and quantity in cart all come from the backend.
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
  compact = false, // narrower cards in horizontal rails
}) {
  const { t } = useTranslation();
  const off = discountPercent(price, mrp);
  const disabled = outOfStock || addDisabled;
  return (
    <View style={[styles.card, compact ? styles.compact : styles.fill]}>
      {/* Image and action are siblings (nested buttons are invalid on web). ADD overlaps the image edge. */}
      <View style={styles.imgWrap}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${unitLabel || ''}, ${formatCurrency(price)}`}
          style={({ pressed }) => pressed && styles.pressed}
        >
          {/* aspectRatio lives on an inner View: on web it collapses when set on the Pressable itself. */}
          <View style={[styles.imgBox, { backgroundColor: pastelFor(id) }]}>
          <ImageWithFallback uri={imageUrl} style={[styles.img, outOfStock && styles.dim]} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
          {off > 0 && !outOfStock ? (
            <View style={styles.offTag}>
              <AppText variant="micro" weight="extrabold" color={colors.textOnPrimary}>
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
        {unitLabel ? (
          <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
            {unitLabel}
          </AppText>
        ) : null}
        <AppText variant="bodyMedium" numberOfLines={2} style={styles.name}>
          {name}
        </AppText>
        <View style={styles.prices}>
          <AppText variant="price">{formatCurrency(price)}</AppText>
          {mrp != null && Number(mrp) > Number(price) ? (
            <AppText variant="caption" color={colors.textMuted} style={styles.mrp}>
              {formatCurrency(mrp)}
            </AppText>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const IMG_INSET = spacing.sm;

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: IMG_INSET },
  fill: { flex: 1 }, // grid cells
  // Rails: fixed width and no flex (react-native-web collapses `flex: 0` + width to the padding).
  compact: { width: 148 },
  pressed: { opacity: 0.85 },
  imgBox: { width: '100%', borderRadius: radius.md, aspectRatio: 1.05, alignItems: 'center', justifyContent: 'center' },
  img: { width: '78%', height: '78%' },
  dim: { opacity: 0.4 },
  offTag: { position: 'absolute', top: 0, left: 0, backgroundColor: colors.primary, borderTopLeftRadius: radius.md, borderBottomRightRadius: radius.md, paddingHorizontal: 6, paddingVertical: 3 },
  oos: { position: 'absolute', bottom: spacing.sm, left: spacing.sm, backgroundColor: colors.dark, borderRadius: radius.xs, paddingHorizontal: 6, paddingVertical: 2 },
  body: { marginTop: spacing.lg + 2 },
  name: { minHeight: 40, marginTop: 2 },
  prices: { flexDirection: 'row', alignItems: 'baseline', marginTop: spacing.xs, flexWrap: 'wrap' },
  mrp: { textDecorationLine: 'line-through', marginLeft: spacing.xs },
  imgWrap: { position: 'relative' },
  action: { position: 'absolute', right: 6, bottom: -14 },
  add: {
    minWidth: 68,
    height: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPressed: { backgroundColor: colors.primaryTint },
  addDisabled: { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
});

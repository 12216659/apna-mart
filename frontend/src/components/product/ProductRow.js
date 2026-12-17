import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Button from '../common/Button';
import ImageWithFallback from '../common/ImageWithFallback';
import QuantityStepper from './QuantityStepper';
import { formatCurrency, formatDistance } from '../../utils/format';
import { hasHigherPrices } from '../../utils/sizes';
import { colors, pastelFor, radius, spacing } from '../../theme';

/**
 * Compact list row (search results, favourites): image, name, unit, store · distance, price, add/stepper.
 * `accessory` renders beside the name (e.g. a heart); `unavailableLabel` replaces the add control
 * when the backend says the item can't be ordered here (e.g. out of range).
 */
export default function ProductRow({ product, quantityInCart = 0, busy, onPress, onAdd, onIncrement, onDecrement, accessory, unavailableLabel }) {
  const { t } = useTranslation();
  const out = product.stockStatus === 'out_of_stock';
  const sizes = product.variants || [];
  const priceText = hasHigherPrices(product) ? t('product.from', { price: formatCurrency(product.price) }) : formatCurrency(product.price);
  const meta = [product.storeName, product.distanceMetres != null ? formatDistance(product.distanceMetres) : null].filter(Boolean).join(' · ');
  return (
    <View style={styles.row}>
      <View style={styles.top}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${product.name}, ${priceText}`} style={({ pressed }) => [styles.info, pressed && styles.pressed]}>
        <View style={[styles.img, { backgroundColor: pastelFor(product.productId) }]}>
          <ImageWithFallback uri={product.imageUrl} style={styles.imgInner} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
        </View>
        <View style={styles.body}>
          <AppText variant="bodyMedium" numberOfLines={2}>
            {product.name}
          </AppText>
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
            {sizes.length ? t('product.sizesCount', { count: sizes.length }) : product.unitLabel}
            {meta ? ` · ${meta}` : ''}
          </AppText>
        </View>
      </Pressable>
      {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
      </View>
      <View style={styles.bottom}>
          <AppText variant="h3">{priceText}</AppText>
          {unavailableLabel ? (
            <AppText variant="label" color={colors.textSecondary} style={styles.unavailable} numberOfLines={2}>
              {unavailableLabel}
            </AppText>
          ) : out ? (
            <AppText variant="label" color={colors.danger}>
              {t('product.outOfStock')}
            </AppText>
          ) : quantityInCart > 0 ? (
            <QuantityStepper value={quantityInCart} size="sm" busy={busy} max={sizes.length ? undefined : Math.min(product.availableQuantity, product.maxPerOrder ?? Infinity)} onIncrement={onIncrement} onDecrement={onDecrement} />
          ) : (
            <Button title={t('product.add')} icon="add" size="sm" variant="secondary" fullWidth={false} loading={busy} onPress={onAdd} accessibilityLabel={t('product.addNamed', { name: product.name })} />
          )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  top: { flexDirection: 'row', gap: spacing.sm },
  info: { flex: 1, flexDirection: 'row', gap: spacing.md },
  pressed: { opacity: 0.8 },
  img: { width: 72, height: 72, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  imgInner: { width: '80%', height: '80%' },
  body: { flex: 1 },
  accessory: { alignSelf: 'flex-start' },
  unavailable: { flexShrink: 1, textAlign: 'right', marginLeft: spacing.md },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm, marginLeft: 72 + spacing.md },
});

import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import BottomSheet from '../common/BottomSheet';
import Button from '../common/Button';
import ImageWithFallback from '../common/ImageWithFallback';
import PricePill from './PricePill';
import QuantityStepper from './QuantityStepper';
import StockBadge from './StockBadge';
import { colors, pastelFor, radius, spacing } from '../../theme';

/**
 * Product quick view (reference "Details" style): big image card, name/brand, store price pill,
 * stock, description, and Add / quantity controls. All values from the backend.
 */
export default function ProductSheet({ product, visible, onClose, quantityInCart = 0, busy, disabled, onAdd, onIncrement, onDecrement, onViewDetails }) {
  const { t } = useTranslation();
  if (!product) return null;
  const out = product.stockStatus === 'out_of_stock';
  const max = Math.min(product.availableQuantity ?? Infinity, product.maxPerOrder ?? Infinity);

  const choosing = Boolean(product.variants?.length && onViewDetails); // sizes are chosen on the product page

  const footer =
    quantityInCart > 0 && !choosing ? (
      <View style={styles.footerRow}>
        <QuantityStepper value={quantityInCart} max={max} busy={busy} onIncrement={onIncrement} onDecrement={onDecrement} />
        <Button title={t('common.done')} variant="secondary" fullWidth={false} onPress={onClose} style={styles.flex} />
      </View>
    ) : (
      <Button title={t(choosing ? 'product.chooseSize' : 'product.addToCart')} icon={choosing ? 'resize-outline' : 'cart-outline'} onPress={choosing ? onViewDetails : onAdd} loading={busy} disabled={out || disabled} testID="sheet-add" />
    );

  return (
    <BottomSheet visible={visible} onClose={onClose} title={product.name} footer={footer}>
      <View style={[styles.imageCard, { backgroundColor: pastelFor(product.productId || product.id) }]}>
        <ImageWithFallback uri={product.imageUrl} style={styles.image} fallbackIcon="basket-outline" iconSize={64} iconColor={colors.primaryDark} />
      </View>
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          {product.brand ? (
            <AppText variant="caption" color={colors.textSecondary}>
              {product.brand}
            </AppText>
          ) : null}
          <AppText variant="bodyMedium" color={colors.textSecondary}>
            {product.unitLabel}
          </AppText>
          {product.storeName ? (
            <AppText variant="caption" color={colors.textSecondary}>
              {t('search.atStore', { store: product.storeName })}
            </AppText>
          ) : null}
        </View>
        <PricePill price={product.price} mrp={product.mrp} />
      </View>
      <View style={styles.badges}>
        <StockBadge status={product.stockStatus} available={product.availableQuantity} />
        {product.maxPerOrder ? (
          <AppText variant="caption" color={colors.textSecondary}>
            {t('product.perOrderLimit', { count: product.maxPerOrder })}
          </AppText>
        ) : null}
      </View>
      {onViewDetails ? (
        <AppText variant="label" color={colors.primary} onPress={onViewDetails} accessibilityRole="link" style={styles.more} testID="sheet-details">
          {t('product.viewDetails')}
        </AppText>
      ) : null}
      {product.description ? (
        <View style={styles.desc}>
          <AppText variant="label" color={colors.textSecondary}>
            {t('product.description')}
          </AppText>
          <AppText variant="body" color={colors.textSecondary} style={styles.descText}>
            {product.description}
          </AppText>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  imageCard: { height: 200, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  image: { width: '70%', height: '80%' },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg, gap: spacing.md },
  flex: { flex: 1 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md, flexWrap: 'wrap' },
  desc: { marginTop: spacing.lg },
  more: { marginTop: spacing.md, alignSelf: 'flex-start', paddingVertical: spacing.xs },
  descText: { marginTop: spacing.xs },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});

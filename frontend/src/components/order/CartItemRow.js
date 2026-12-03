import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import Chip from '../common/Chip';
import ImageWithFallback from '../common/ImageWithFallback';
import QuantityStepper from '../product/QuantityStepper';
import { formatCurrency } from '../../utils/format';
import { colors, pastelFor, radius, spacing } from '../../theme';

/**
 * One cart line: image, name, unit × backend price, backend line total, stepper.
 * `issue` (from the checkout preview) flags items that can't be ordered in this quantity.
 * Read-only when no stepper handlers are given (order summaries).
 */
export default function CartItemRow({ item, busy, onIncrement, onDecrement, onPress, issue }) {
  const { t } = useTranslation();
  const editable = Boolean(onIncrement && onDecrement);
  const issueLabel =
    issue === 'OUT_OF_STOCK'
      ? t('product.outOfStock')
      : issue === 'QUANTITY_UNAVAILABLE'
        ? t('cart.qtyLimit', { count: item.availableQuantity })
        : null;
  return (
    <View style={styles.row}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={item.name} style={styles.info}>
        <View style={[styles.img, { backgroundColor: pastelFor(item.productId) }]}>
          <ImageWithFallback uri={item.imageUrl} style={styles.imgInner} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
        </View>
        <View style={styles.body}>
          <AppText variant="bodyMedium" numberOfLines={2}>
            {item.name}
          </AppText>
          <AppText variant="caption" color={colors.textSecondary}>
            {[item.unitLabel, `${formatCurrency(item.price)}${editable ? '' : ` × ${item.quantity}`}`].filter(Boolean).join(' · ')}
          </AppText>
          {issueLabel ? <Chip label={issueLabel} tone="danger" icon="alert-circle-outline" style={styles.issue} /> : null}
        </View>
      </Pressable>
      <View style={styles.right}>
        <AppText variant="h3">{formatCurrency(item.lineTotal)}</AppText>
        {editable ? (
          <QuantityStepper
            value={item.quantity}
            size="sm"
            busy={busy}
            max={item.availableQuantity}
            onIncrement={onIncrement}
            onDecrement={onDecrement}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  info: { flex: 1, flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  img: { width: 60, height: 60, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  imgInner: { width: '80%', height: '80%' },
  body: { flex: 1 },
  issue: { alignSelf: 'flex-start', marginTop: spacing.xs },
  right: { alignItems: 'flex-end', gap: spacing.sm },
});

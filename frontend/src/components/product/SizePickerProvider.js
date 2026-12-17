// Customer app: the "choose a size" sheet. "Add" on a card of a product sold in several sizes opens it
// (hooks/useCartActions); each size has its own Add / stepper and becomes its own line in the cart.
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import BottomSheet from '../common/BottomSheet';
import Button from '../common/Button';
import QuantityStepper from './QuantityStepper';
import StockBadge from './StockBadge';
import { SizePickerContext } from '../../context/SizePickerContext';
import useCartActions from '../../hooks/useCartActions';
import { formatCurrency } from '../../utils/format';
import { asSize } from '../../utils/sizes';
import { colors, spacing } from '../../theme';

function SizeRow({ item, cart, fulfilment }) {
  const { t } = useTranslation();
  const qty = cart.quantityOf(item);
  const busy = cart.isBusy(item);
  const out = item.stockStatus === 'out_of_stock';
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <AppText variant="bodyMedium">{item.unitLabel}</AppText>
        <View style={styles.prices}>
          <AppText variant="h3">{formatCurrency(item.price)}</AppText>
          {item.mrp != null && Number(item.mrp) > Number(item.price) ? (
            <AppText variant="caption" color={colors.textMuted} style={styles.mrp}>
              {formatCurrency(item.mrp)}
            </AppText>
          ) : null}
        </View>
      </View>
      {out || item.stockStatus === 'low_stock' ? <StockBadge status={item.stockStatus} available={item.availableQuantity} /> : null}
      {out && !qty ? null : qty > 0 ? (
        <QuantityStepper value={qty} size="sm" busy={busy} max={Math.min(item.availableQuantity, item.maxPerOrder ?? Infinity)} onIncrement={() => cart.increment(item)} onDecrement={() => cart.decrement(item)} />
      ) : (
        <Button
          title={t('product.add')}
          icon="add"
          size="sm"
          variant="secondary"
          fullWidth={false}
          loading={busy}
          onPress={() => cart.add(item, { fulfilment })}
          accessibilityLabel={t('product.addNamed', { name: `${item.name} ${item.unitLabel}` })}
          testID={`pick-size-${item.productId}`}
        />
      )}
    </View>
  );
}

export default function SizePickerProvider({ children }) {
  const { t } = useTranslation();
  const cart = useCartActions();
  const [open, setOpen] = useState(null); // { product, fulfilment }
  const pick = useCallback((product, { fulfilment } = {}) => setOpen({ product, fulfilment }), []);
  const close = () => setOpen(null);
  return (
    <SizePickerContext.Provider value={pick}>
      {children}
      {open ? (
        <BottomSheet visible onClose={close} title={open.product.name} footer={<Button title={t('common.done')} onPress={close} testID="size-picker-done" />}>
          <AppText variant="bodySm" color={colors.textSecondary}>
            {t('product.chooseSize')}
          </AppText>
          {open.product.variants.map((v) => (
            <SizeRow key={v.id} item={asSize(open.product, v)} cart={cart} fulfilment={open.fulfilment} />
          ))}
        </BottomSheet>
      ) : null}
    </SizePickerContext.Provider>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  flex: { flex: 1 },
  prices: { flexDirection: 'row', alignItems: 'baseline' },
  mrp: { textDecorationLine: 'line-through', marginLeft: spacing.xs },
});

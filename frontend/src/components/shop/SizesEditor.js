// The sizes of a product in the Add / Edit form (sizes from the chosen measurement's list): pack size, price, MRP, stock and visibility for each.
// The pack size of an Apna Mart catalogue product is shown locked (`canRename: false`).
// Opening stock is typed only for a new size; a saved one is changed with the "Adjust stock" sheet.
import { StyleSheet, Switch, View } from 'react-native';
import { Controller, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, FormField, IconButton } from '../common';
import StockBadge from '../product/StockBadge';
import UnitField from './UnitField';
import { MAX_SIZES } from '../../validation/shopSchemas';
import { colors, spacing } from '../../theme';

/** `saved`: the sizes the backend has; `canRemove(size)` gets undefined for a row not saved yet. */
export default function SizesEditor({ control, measure, fields, saved = [], error, canRemove, onAdd, onRemove, onAdjust }) {
  const { t } = useTranslation();
  const labels = (useWatch({ control, name: 'sizes' }) || []).map((s) => s?.unitLabel);
  return (
    <View>
      <AppText variant="h3">{t('shop.sizes.title')}</AppText>
      <AppText variant="caption" color={colors.textSecondary} style={styles.hint}>
        {t('shop.sizes.hint')}
      </AppText>
      {fields.map((field, i) => {
        const size = saved.find((s) => s.id === field.id);
        const name = t('shop.sizes.number', { number: i + 1 });
        return (
          <Card key={field.key} style={styles.card} testID={`pf-size-${i}`}>
            <View style={styles.row}>
              <AppText variant="bodyMedium" style={styles.flex}>
                {size?.unitLabel || name}
              </AppText>
              {size ? (
                <View>
                  <StockBadge status={size.stockStatus} available={size.availableQuantity} />
                </View>
              ) : null}
              {canRemove(size) ? <IconButton icon="trash-outline" variant="plain" size={36} onPress={() => onRemove(i, size)} accessibilityLabel={t('shop.sizes.removeNamed', { size: size?.unitLabel || name })} testID={`pf-size-${i}-remove`} /> : null}
            </View>
            <UnitField onceTouched control={control} measure={measure} disabled={size?.canRename === false} name={`sizes.${i}.unitLabel`} taken={labels.filter((_, j) => j !== i)} testID={`pf-size-${i}-unit`} />
            <View style={styles.twoCol}>
              <View style={styles.flex}>
                <FormField onceTouched control={control} name={`sizes.${i}.price`} label={t('shop.form.price')} prefix="₹" keyboardType="decimal-pad" testID={`pf-size-${i}-price`} />
              </View>
              <View style={styles.flex}>
                <FormField onceTouched control={control} name={`sizes.${i}.mrp`} label={t('shop.form.mrp')} prefix="₹" keyboardType="decimal-pad" placeholder={t('shop.form.optional')} testID={`pf-size-${i}-mrp`} />
              </View>
            </View>
            <View style={styles.twoCol}>
              {size ? null : (
                <View style={styles.flex}>
                  <FormField onceTouched control={control} name={`sizes.${i}.stock`} label={t('shop.form.openingStock')} keyboardType="number-pad" testID={`pf-size-${i}-stock`} />
                </View>
              )}
              <View style={styles.flex}>
                <FormField onceTouched control={control} name={`sizes.${i}.lowStockThreshold`} label={t('shop.form.lowStockAt')} keyboardType="number-pad" testID={`pf-size-${i}-threshold`} />
              </View>
            </View>
            <View style={styles.row}>
              {size ? <Button title={t('shop.form.adjustStock')} variant="ghost" size="sm" icon="cube-outline" fullWidth={false} onPress={() => onAdjust(size)} testID={`pf-size-${i}-adjust`} /> : null}
              <View style={styles.flex} />
              <Controller
                control={control}
                name={`sizes.${i}.isActive`}
                render={({ field: { value, onChange } }) => (
                  <>
                    <AppText variant="caption" color={colors.textSecondary}>
                      {value ? t('shop.products.visible') : t('shop.products.hiddenShort')}
                    </AppText>
                    <Switch
                      value={value}
                      onValueChange={onChange}
                      trackColor={{ true: colors.primary, false: colors.border }}
                      thumbColor={colors.surface}
                      activeThumbColor={colors.surface}
                      accessibilityLabel={t('shop.products.visibleNamed', { name: size?.unitLabel || name })}
                      testID={`pf-size-${i}-visible`}
                    />
                  </>
                )}
              />
            </View>
          </Card>
        );
      })}
      {error ? (
        <AppText variant="caption" color={colors.danger} style={styles.error}>
          {t(error, { defaultValue: error })}
        </AppText>
      ) : null}
      {fields.length < MAX_SIZES ? <Button title={t('shop.sizes.add')} variant="outline" icon="add" onPress={onAdd} style={styles.add} testID="pf-size-add" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { marginTop: spacing.xs, marginBottom: spacing.md },
  card: { marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  twoCol: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  error: { marginBottom: spacing.md },
  add: { marginBottom: spacing.lg },
});

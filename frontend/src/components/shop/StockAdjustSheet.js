// "Adjust stock" sheet (add or remove, reason, note) shared by Products, Edit product and the Dashboard.
// The backend refuses anything that would make stock negative and records every change.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, BottomSheet, Button, Chip, FormField, InlineAlert, SegmentedTabs, useToast } from '../common';
import { useShopMutations } from '../../hooks/useShop';
import { REMOVING_REASONS, STOCK_REASONS, stockAdjustSchema } from '../../validation/shopSchemas';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

/** Signed change sent to the backend. */
export const signedChange = ({ amount, direction }) => (direction === 'remove' ? -amount : amount);

/** `askSize`: the product is sold in several sizes and the shopkeeper still has to pick one. */
export default function StockAdjustSheet({ product: given, askSize = false, onClose }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { adjustStock } = useShopMutations();
  const [formError, setFormError] = useState('');
  const [size, setSize] = useState(null);
  const choose = askSize && given.sizes?.length > 0;
  const product = choose ? { ...size, name: given.name } : given;
  const ready = !choose || Boolean(size);
  const label = given.sizes?.length ? `${given.name} (${product.unitLabel})` : given.name;
  const { control, handleSubmit, setError, setValue, formState } = useForm({
    resolver: zodResolver(stockAdjustSchema),
    defaultValues: { amount: '', direction: 'add', reason: 'restock', note: '' },
    mode: 'onTouched',
  });
  const direction = useWatch({ control, name: 'direction' });
  const reason = useWatch({ control, name: 'reason' });

  const pickReason = (r) => {
    setValue('reason', r);
    setValue('direction', REMOVING_REASONS.includes(r) ? 'remove' : r === 'correction' ? direction : 'add');
  };

  const onSubmit = handleSubmit(async (v) => {
    setFormError('');
    try {
      const updated = await adjustStock.mutateAsync({ id: product.id, change: signedChange(v), reason: v.reason, note: v.note });
      toast.show(t('shop.inv.updated', { name: label, count: updated.availableQuantity }), 'success');
      onClose();
    } catch (e) {
      if (e?.code === 'STOCK_NEGATIVE') setError('amount', { type: 'server', message: t('shop.inv.negative', { count: e.details?.available ?? product.availableQuantity }) });
      else if (!applyServerErrors(e, setError, t)) setFormError(errorMessage(e, t));
    }
  });

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={t('shop.inv.adjustTitle')}
      footer={<Button title={t('shop.inv.save')} onPress={onSubmit} loading={formState.isSubmitting} disabled={!ready} testID="adjust-save" />}
    >
      <AppText variant="bodyMedium">{product.name}</AppText>
      {choose ? (
        <>
          <AppText variant="label" style={styles.label}>
            {t('shop.sizes.which')}
          </AppText>
          <View style={styles.chips}>
            {given.sizes.map((s) => (
              <Chip key={s.id} label={s.unitLabel} selected={size?.id === s.id} onPress={() => setSize(s)} testID={`adjust-size-${s.id}`} />
            ))}
          </View>
        </>
      ) : null}
      {ready ? (
        <AppText variant="caption" color={colors.textSecondary}>
          {t('shop.inv.current', { count: product.availableQuantity, unit: product.unitLabel })}
        </AppText>
      ) : null}
      <InlineAlert message={formError} style={styles.gapMd} />
      <AppText variant="label" style={styles.label}>
        {t('shop.inv.reason')}
      </AppText>
      <View style={styles.chips}>
        {STOCK_REASONS.map((r) => (
          <Chip key={r} label={t(`shop.inv.reasons.${r}`)} selected={reason === r} onPress={() => pickReason(r)} testID={`adjust-reason-${r}`} />
        ))}
      </View>
      {reason === 'correction' ? (
        <Controller
          control={control}
          name="direction"
          render={({ field: { value, onChange } }) => (
            <SegmentedTabs
              value={value}
              onChange={onChange}
              tabs={[
                { key: 'add', label: t('shop.inv.add') },
                { key: 'remove', label: t('shop.inv.remove') },
              ]}
            />
          )}
        />
      ) : null}
      <FormField
        control={control}
        name="amount"
        label={direction === 'remove' ? t('shop.inv.amountRemove') : t('shop.inv.amountAdd')}
        keyboardType="number-pad"
        prefix={direction === 'remove' ? '−' : '+'}
        testID="adjust-amount"
      />
      <FormField control={control} name="note" label={t('shop.inv.note')} placeholder={t('shop.form.optional')} testID="adjust-note" />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: spacing.md, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  gapMd: { marginTop: spacing.md },
});

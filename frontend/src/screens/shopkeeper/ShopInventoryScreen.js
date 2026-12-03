// Inventory (F7): stock levels with a low-stock filter, and an "Adjust stock" sheet (add or remove,
// reason, note). The backend refuses anything that would make stock negative; every change is
// recorded in stock history. params: { lowStock?, adjust?: storeProductId }
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, BottomSheet, Button, Chip, FormField, Header, InlineAlert, Screen, SearchBar, SegmentedTabs, SkeletonStoreRow, useToast } from '../../components/common';
import { ShopProductRow } from './ShopProductsScreen';
import useDebounce from '../../hooks/useDebounce';
import { flattenPages } from '../../hooks/useCatalog';
import { useShopMutations, useShopProduct, useShopProducts } from '../../hooks/useShop';
import { REMOVING_REASONS, STOCK_REASONS, stockAdjustSchema } from '../../validation/shopSchemas';
import { SEARCH_DEBOUNCE_MS } from '../../config/constants';
import { applyServerErrors } from '../../utils/serverErrors';
import { errorMessage } from '../../utils/errorMessage';
import { colors, spacing } from '../../theme';

/** Signed change sent to the backend. */
export const signedChange = ({ amount, direction }) => (direction === 'remove' ? -amount : amount);

function AdjustSheet({ product, onClose }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { adjustStock } = useShopMutations();
  const [formError, setFormError] = useState('');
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
      toast.show(t('shop.inv.updated', { name: product.name, count: updated.availableQuantity }), 'success');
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
      footer={<Button title={t('shop.inv.save')} onPress={onSubmit} loading={formState.isSubmitting} testID="adjust-save" />}
    >
      <AppText variant="bodyMedium">{product.name}</AppText>
      <AppText variant="caption" color={colors.textSecondary}>
        {t('shop.inv.current', { count: product.availableQuantity, unit: product.unitLabel })}
      </AppText>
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

export default function ShopInventoryScreen({ navigation, route }) {
  const { t } = useTranslation();
  const [view, setView] = useState(route.params?.lowStock ? 'low' : 'all');
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  const [adjustId, setAdjustId] = useState(route.params?.adjust ?? null);
  // Follow params from the dashboard / product form (render-time adjustment, no effect).
  const [seen, setSeen] = useState(route.params);
  if (route.params !== seen) {
    setSeen(route.params);
    if (route.params?.lowStock) setView('low');
    if (route.params?.adjust) setAdjustId(route.params.adjust);
  }

  const products = useShopProducts({ q, status: 'active', lowStock: view === 'low' });
  const list = flattenPages(products.data);
  const fromList = list.find((p) => p.id === adjustId);
  const fetched = useShopProduct(adjustId && !fromList ? adjustId : null);
  const adjusting = fromList || fetched.data || null;

  const close = () => {
    setAdjustId(null);
    navigation.setParams({ adjust: undefined });
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header title={t('shop.inv.title')} />
      <SegmentedTabs
        value={view}
        onChange={setView}
        tabs={[
          { key: 'all', label: t('shop.inv.all') },
          { key: 'low', label: t('shop.inv.low') },
        ]}
      />
      <View style={styles.search}>
        <SearchBar value={text} onChangeText={setText} placeholder={t('shop.products.search')} muted />
      </View>
      <AsyncContent
        loading={products.isLoading}
        error={products.error}
        onRetry={products.refetch}
        isEmpty={!list.length}
        loadingView={
          <View>
            <SkeletonStoreRow />
            <SkeletonStoreRow />
          </View>
        }
        empty={view === 'low' ? { icon: 'checkmark-circle-outline', title: t('shop.dash.stockOk'), body: '' } : { icon: 'cube-outline', title: t('shop.products.empty'), body: '' }}
      >
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          refreshing={products.isRefetching && !products.isFetchingNextPage}
          onRefresh={products.refetch}
          onEndReachedThreshold={0.4}
          onEndReached={() => products.hasNextPage && !products.isFetchingNextPage && products.fetchNextPage()}
          ListFooterComponent={products.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={styles.more} /> : null}
          renderItem={({ item }) => (
            <ShopProductRow
              product={item}
              onPress={() => setAdjustId(item.id)}
              right={
                <View style={styles.actions}>
                  <Button title={t('shop.inv.adjust')} size="sm" variant="secondary" fullWidth={false} onPress={() => setAdjustId(item.id)} testID={`adjust-${item.id}`} />
                  <AppText variant="label" color={colors.primary} onPress={() => navigation.navigate('StockHistory', { id: item.id, name: item.name })} accessibilityRole="link">
                    {t('shop.inv.history')}
                  </AppText>
                </View>
              }
            />
          )}
        />
      </AsyncContent>
      {adjusting ? <AdjustSheet key={adjusting.id} product={adjusting} onClose={close} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { marginVertical: spacing.md },
  list: { paddingBottom: spacing.xxxl },
  more: { marginVertical: spacing.lg },
  actions: { alignItems: 'center', gap: spacing.sm },
  label: { marginTop: spacing.md, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  gapMd: { marginTop: spacing.md },
});

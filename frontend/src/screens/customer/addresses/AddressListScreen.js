// Saved addresses: list, add, edit, delete, set default; params.mode 'select' = tap to shop there.
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, AsyncContent, Badge, Button, Card, Chip, ConfirmDialog, Header, IconButton, Screen, SkeletonStoreRow, useToast } from '../../../components/common';
import { useLocation } from '../../../context/LocationContext';
import { useAddresses, useAddressMutations } from '../../../hooks/useLocationData';
import { ADDRESS_ICONS, formatAddress, shortLabel } from '../../../utils/address';
import { errorMessage } from '../../../utils/errorMessage';
import { colors, spacing } from '../../../theme';
import { goToShopping } from '../../location/LocationSetupScreen';

function AddressCard({ address, selectMode, onSelect, onEdit, onDelete, onDefault, busy }) {
  const { t } = useTranslation();
  const s = address.serviceability;
  return (
    <Card elevated style={styles.card}>
      <Pressable onPress={selectMode ? onSelect : onEdit} accessibilityRole="button" accessibilityLabel={`${t(`address.types.${address.type}`)}, ${formatAddress(address)}`} style={({ pressed }) => [styles.row, pressed && styles.pressedRow]}>
        <View style={styles.icon}>
          <Ionicons name={ADDRESS_ICONS[address.type] || 'location-outline'} size={20} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <AppText variant="h3">{t(`address.types.${address.type}`)}</AppText>
            {address.isDefault ? <Badge label={t('address.default')} tone="primary" style={styles.badge} /> : null}
          </View>
          <AppText variant="bodySm" color={colors.textSecondary} style={styles.text}>
            {formatAddress(address)}
          </AppText>
          {s ? (
            <View style={styles.service}>
              {s.serviceable ? (
                <Chip label={t('location.serviceable', { count: s.storeCount })} tone="primary" icon="storefront-outline" />
              ) : (
                <Chip label={t('location.notServiceable')} tone="accent" icon="information-circle-outline" />
              )}
            </View>
          ) : null}
        </View>
      </Pressable>
      {!selectMode ? (
        <View style={styles.actions}>
          {!address.isDefault ? <Button title={t('address.setDefault')} variant="ghost" size="sm" fullWidth={false} onPress={onDefault} disabled={busy} /> : <View />}
          <View style={styles.actionIcons}>
            <IconButton icon="create-outline" variant="plain" size={40} onPress={onEdit} accessibilityLabel={t('address.edit')} />
            <IconButton icon="trash-outline" variant="plain" size={40} onPress={onDelete} accessibilityLabel={t('address.delete')} disabled={busy} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

export default function AddressListScreen({ navigation, route }) {
  const selectMode = route.params?.mode === 'select';
  const { t } = useTranslation();
  const toast = useToast();
  const { selected, setDraftPick, setLocation } = useLocation();
  const addresses = useAddresses();
  const { remove, makeDefault } = useAddressMutations();
  const [toDelete, setToDelete] = useState(null);

  const addNew = () => {
    setDraftPick(selected ? { latitude: selected.latitude, longitude: selected.longitude } : null);
    navigation.navigate('LocationPicker', { mode: 'address' });
  };

  const select = async (a) => {
    await setLocation({ latitude: a.latitude, longitude: a.longitude, label: shortLabel(a), addressId: a.id });
    goToShopping(navigation);
  };

  const confirmDelete = async () => {
    try {
      await remove.mutateAsync(toDelete.id);
      toast.show(t('address.deleted'), 'success');
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    } finally {
      setToDelete(null);
    }
  };

  const onDefault = async (a) => {
    try {
      await makeDefault.mutateAsync(a.id);
    } catch (e) {
      toast.show(errorMessage(e, t), 'error');
    }
  };

  const list = addresses.data || [];

  return (
    <Screen>
      <Header back large={false} title={selectMode ? t('home.changeLocation') : t('address.listTitle')} right={<IconButton icon="add" variant="tint" onPress={addNew} accessibilityLabel={t('address.add')} testID="address-add" />} />
      {selectMode ? (
        <Card
          onPress={() => {
            setDraftPick(selected ? { latitude: selected.latitude, longitude: selected.longitude } : null);
            navigation.navigate('LocationPicker', { mode: 'select' });
          }}
          style={styles.mapCard}
          accessibilityLabel={t('location.pickOnMap')}
        >
          <Ionicons name="map-outline" size={20} color={colors.primary} />
          <AppText variant="bodyMedium" color={colors.primaryDark} style={styles.flex}>
            {t('location.pickOnMap')}
          </AppText>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Card>
      ) : null}
      {selectMode && list.length ? (
        <AppText variant="caption" color={colors.textSecondary} style={styles.hint}>
          {t('address.selectHint')}
        </AppText>
      ) : null}
      <AsyncContent
        loading={addresses.isLoading}
        error={addresses.error}
        onRetry={addresses.refetch}
        isEmpty={!list.length}
        loadingView={
          <View>
            <SkeletonStoreRow />
            <SkeletonStoreRow />
          </View>
        }
        empty={{ icon: 'location-outline', title: t('address.emptyTitle'), body: t('address.emptyBody'), actionLabel: t('address.add'), onAction: addNew }}
      >
        <FlatList
          data={list}
          keyExtractor={(a) => a.id}
          contentContainerStyle={styles.list}
          refreshing={addresses.isRefetching}
          onRefresh={addresses.refetch}
          renderItem={({ item }) => (
            <AddressCard
              address={item}
              selectMode={selectMode}
              busy={remove.isPending || makeDefault.isPending}
              onSelect={() => select(item)}
              onEdit={() => {
                setDraftPick(null);
                navigation.navigate('AddressForm', { id: item.id });
              }}
              onDelete={() => setToDelete(item)}
              onDefault={() => onDefault(item)}
            />
          )}
          ListFooterComponent={<Button title={t('address.add')} variant="outline" icon="add" onPress={addNew} style={styles.addBtn} />}
        />
      </AsyncContent>
      <ConfirmDialog
        visible={Boolean(toDelete)}
        title={t('address.deleteConfirm')}
        message={toDelete ? `${formatAddress(toDelete)}\n\n${t('address.deleteBody')}` : ''}
        confirmLabel={t('address.delete')}
        destructive
        loading={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={confirmDelete}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { marginBottom: spacing.sm },
  mapCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg, padding: spacing.md },
  list: { paddingBottom: spacing.xxxl },
  card: { marginBottom: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  pressedRow: { opacity: 0.8 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { marginTop: 1 },
  text: { marginTop: spacing.xs },
  service: { flexDirection: 'row', marginTop: spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.xs },
  actionIcons: { flexDirection: 'row' },
  addBtn: { marginTop: spacing.sm },
});

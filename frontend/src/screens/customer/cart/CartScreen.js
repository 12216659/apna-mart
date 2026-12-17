// Cart: one card per shop. Every shop is checked out on its own (own total, own order), so this
// screen only lists what is in each cart; quantities and delivery/pickup are on the shop's summary.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Avatar, Button, Card, Chip, Divider, EmptyState, ErrorState, Header, Screen } from '../../../components/common';
import { useCart } from '../../../context/CartContext';
import { formatCurrency } from '../../../utils/format';
import { colors, pastelFor, spacing } from '../../../theme';

const SHOWN_ITEMS = 4;

function ShopCard({ shop, onOpen }) {
  const { t } = useTranslation();
  const { store, items } = shop;
  const hidden = items.length - SHOWN_ITEMS;
  return (
    <Card elevated style={styles.card} testID={`cart-shop-${store.id}`}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={store.name} style={styles.head}>
        <Avatar name={store.name} uri={store.logoUrl} size={44} shape="square" background={pastelFor(store.id)} />
        <View style={styles.flex}>
          <AppText variant="h3" numberOfLines={1}>
            {store.name}
          </AppText>
          <AppText variant="caption" color={colors.textSecondary}>
            {t('common.items', { count: shop.itemCount })}
          </AppText>
        </View>
        <AppText variant="h2">{formatCurrency(shop.subtotal)}</AppText>
      </Pressable>
      {store.isOpen === false ? <Chip label={t('cart.storeClosed')} tone="accent" icon="time-outline" style={styles.closed} /> : null}
      <Divider />
      {items.slice(0, SHOWN_ITEMS).map((it) => (
        <View key={it.productId} style={styles.line}>
          <AppText variant="bodySm" numberOfLines={1} style={styles.flex}>
            {[it.name, it.unitLabel].filter(Boolean).join(' · ')}
          </AppText>
          <AppText variant="bodySm" color={colors.textSecondary}>{`× ${it.quantity}`}</AppText>
        </View>
      ))}
      {hidden > 0 ? (
        <AppText variant="caption" color={colors.textSecondary}>
          {t('cart.moreItems', { count: hidden })}
        </AppText>
      ) : null}
      <Button title={t('cart.checkoutShop', { store: store.name })} truncate iconRight="arrow-forward" onPress={onOpen} style={styles.cta} testID={`cart-checkout-${store.id}`} />
    </Card>
  );
}

export default function CartScreen({ navigation }) {
  const { t } = useTranslation();
  const { shops, shopCount, loadError, refresh } = useCart();

  if (!shopCount) {
    return (
      <Screen>
        <Header title={t('cart.title')} back />
        {loadError ? (
          <ErrorState error={loadError} onRetry={() => refresh().catch(() => {})} />
        ) : (
          <EmptyState icon="cart-outline" title={t('cart.emptyTitle')} body={t('cart.emptyBody')} actionLabel={t('product.browseStores')} onAction={() => navigation.navigate('CustomerTabs', { screen: 'StoresTab' })} />
        )}
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <Header title={t('cart.yourCart')} subtitle={t('cart.shops', { count: shopCount })} back />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          {shopCount > 1 ? (
            <View style={styles.note}>
              <Ionicons name="information-circle-outline" size={18} color={colors.primary} />
              <AppText variant="bodySm" color={colors.textSecondary} style={styles.flex}>
                {t('cart.separate')}
              </AppText>
            </View>
          ) : null}
          {shops.map((shop) => (
            <ShopCard key={shop.store.id} shop={shop} onOpen={() => navigation.navigate('ShopCart', { storeId: shop.store.id })} />
          ))}
          <Button title={t('cart.addFromMore')} variant="ghost" icon="add" onPress={() => navigation.navigate('CustomerTabs', { screen: 'StoresTab' })} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxxl },
  content: { paddingHorizontal: spacing.screen, width: '100%', maxWidth: 720, alignSelf: 'center' },
  note: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  card: { marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  closed: { marginTop: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.md, paddingVertical: 3 },
  cta: { marginTop: spacing.md },
  flex: { flex: 1 },
});

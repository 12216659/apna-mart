// DEV ONLY – visual check of every shared component (reachable only when env.enableDevTools).
// The values below are layout samples for this gallery, never used by real screens.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  AppText,
  Badge,
  BottomSheet,
  Button,
  Card,
  CartButton,
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Header,
  IconButton,
  Input,
  OtpInput,
  Screen,
  SearchBar,
  SectionHeader,
  SegmentedTabs,
  SkeletonStoreRow,
  SkeletonTileGrid,
  useToast,
} from '../../components/common';
import CategoryTile from '../../components/product/CategoryTile';
import CollectionCard from '../../components/product/CollectionCard';
import ProductCard from '../../components/product/ProductCard';
import QuantityStepper from '../../components/product/QuantityStepper';
import PricePill from '../../components/product/PricePill';
import StockBadge from '../../components/product/StockBadge';
import StoreCard from '../../components/store/StoreCard';
import RadiusNotice from '../../components/store/RadiusNotice';
import DeliveryMethodSelector from '../../components/store/DeliveryMethodSelector';
import StatusBadge from '../../components/order/StatusBadge';
import OrderTimeline from '../../components/order/OrderTimeline';
import PriceBreakdown from '../../components/order/PriceBreakdown';
import CartSummaryBar from '../../components/order/CartSummaryBar';
import { useLanguage } from '../../context/LanguageContext';
import { LANGUAGES } from '../../config/constants';
import { ERROR_CODES } from '../../config/errorCodes';
import { colors, spacing } from '../../theme';

const SAMPLE = 'Gallery sample';

export default function ComponentGalleryScreen() {
  const { t } = useTranslation();
  const { lang, changeLanguage } = useLanguage();
  const toast = useToast();
  const [qty, setQty] = useState(2);
  const [otp, setOtp] = useState('12');
  const [tab, setTab] = useState('all');
  const [method, setMethod] = useState('delivery');
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [search, setSearch] = useState('');

  return (
    <Screen scroll>
      <Header back title={t('dev.gallery')} right={<CartButton />} />
      <AppText variant="caption" color={colors.textSecondary}>
        {t('dev.devOnly')}
      </AppText>

      <SectionHeader title={t('language.title')} />
      <View style={styles.wrap}>
        {LANGUAGES.map((l) => (
          <Chip key={l.code} label={l.label} selected={lang === l.code} onPress={() => changeLanguage(l.code)} />
        ))}
      </View>

      <SectionHeader title="Typography" />
      <AppText variant="display">{t('app.name')}</AppText>
      <AppText variant="displayLight">{t('app.tagline')}</AppText>
      <AppText variant="h1">{t('tabs.home')} · h1</AppText>
      <AppText variant="h2">{t('order.status.out_for_delivery')} · h2</AppText>
      <AppText variant="body" color={colors.textSecondary}>{t('errors.network')}</AppText>

      <SectionHeader title="Buttons" />
      <View style={styles.stack}>
        <Button title={t('product.addToCart')} icon="cart-outline" onPress={() => toast.show(t('product.addToCart'), 'success')} />
        <Button title={t('common.continue')} variant="outline" onPress={() => {}} />
        <Button title={t('common.loading')} loading onPress={() => {}} />
        <View style={styles.row}>
          <Button title={t('common.cancel')} variant="ghost" fullWidth={false} onPress={() => {}} />
          <Button title={t('common.confirm')} variant="danger" fullWidth={false} onPress={() => setDialog(true)} />
          <IconButton icon="chevron-back" accessibilityLabel={t('common.back')} />
          <IconButton icon="cart-outline" variant="dark" size={32} rounded="square" accessibilityLabel="cart" />
          <IconButton icon="notifications-outline" badge={3} accessibilityLabel="notifications" />
        </View>
        <Button title="Bottom sheet" variant="secondary" onPress={() => setSheet(true)} />
      </View>

      <SectionHeader title="Inputs" />
      <SearchBar value={search} onChangeText={setSearch} onFilterPress={() => {}} />
      <View style={styles.gap} />
      <Input label="Username" placeholder="ravi_kumar" leftIcon="person-outline" />
      <Input label="Password" secure placeholder="••••••••" error="Username already taken. Please choose another username." />
      <OtpInput value={otp} onChange={setOtp} />

      <SectionHeader title="Chips & badges" />
      <View style={styles.wrap}>
        <Chip label="In-store price" tone="highlight" />
        <Chip label="Low prices" />
        <Badge label={t('product.new')} />
        <Badge label="3" icon="cart" tone="dark" />
        <StockBadge status="in_stock" />
        <StockBadge status="low_stock" available={3} />
        <StockBadge status="out_of_stock" />
        <StatusBadge status="preparing" />
        <StatusBadge status="delivered" />
        <StatusBadge status="cancelled" />
      </View>
      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'all', label: 'All' },
          { key: 'active', label: 'Active' },
          { key: 'completed', label: 'Completed' },
          { key: 'cancelled', label: 'Cancelled' },
        ]}
      />

      <SectionHeader title="Category tiles (reference: Home)" onAction={() => {}} />
      <RadiusNotice />
      <View style={[styles.tiles, styles.gapTop]}>
        {['Vegetables', 'Pulses', 'Fruits', 'Dairy'].map((n, i) => (
          <CategoryTile key={n} id={n} name={n} isNew={i === 1} inCartCount={i === 2 ? 3 : 0} />
        ))}
      </View>

      <SectionHeader title="Collection cards (reference: Collections)" />
      <View style={styles.row}>
        <View style={styles.flex}>
          <CollectionCard id="a" title="Fresh Fruits & Vegetables" priceLabel="₹70" onAction={() => {}} tall />
        </View>
        <View style={styles.flex}>
          <CollectionCard id="b" title="Bakery & Snacks" priceLabel="₹60" onAction={() => {}} />
        </View>
      </View>

      <SectionHeader title="Product cards" />
      <View style={styles.row}>
        <ProductCard id="p1" name={`${SAMPLE} product`} unitLabel="1 kg" price={48} mrp={55} onAdd={() => {}} />
        <View style={styles.hgap} />
        <ProductCard id="p2" name={`${SAMPLE} product`} unitLabel="500 g" price={32} quantityInCart={qty} maxQuantity={5} onIncrement={() => setQty(qty + 1)} onDecrement={() => setQty(Math.max(0, qty - 1))} />
      </View>
      <View style={[styles.row, styles.gapTop]}>
        <QuantityStepper value={qty} max={5} onIncrement={() => setQty(qty + 1)} onDecrement={() => setQty(Math.max(0, qty - 1))} />
        <View style={styles.hgap} />
        <PricePill price={8} mrp={10} />
      </View>

      <SectionHeader title="Store rows (reference: Home)" />
      <Card>
        <StoreCard name={`${SAMPLE} store`} category="Supermarket" distanceMetres={320} isOpen deliveryAvailable pickupAvailable tags={[{ label: 'In-store price', tone: 'highlight' }]} />
        <StoreCard name={`${SAMPLE} kirana`} category="General store" distanceMetres={480} isOpen={false} pickupAvailable />
      </Card>

      <SectionHeader title="Delivery method" />
      <DeliveryMethodSelector
        value={method}
        onChange={setMethod}
        options={[
          { method: 'delivery', available: true, feeLabel: 'Fee from backend', description: 'Description from backend' },
          { method: 'pickup', available: true, description: 'Pickup instructions from backend' },
        ]}
      />

      <SectionHeader title="Order" />
      <Card>
        <OrderTimeline
          steps={[
            { key: 'placed', done: true },
            { key: 'confirmed', done: true },
            { key: 'preparing', current: true },
            { key: 'out_for_delivery' },
            { key: 'delivered' },
          ]}
        />
        <PriceBreakdown
          lines={[
            { key: 'subtotal', amount: 240 },
            { key: 'deliveryFee', amount: 20 },
            { key: 'discount', amount: 10, negative: true },
          ]}
          total={250}
        />
      </Card>

      <SectionHeader title="Loading / empty / error" />
      <SkeletonStoreRow />
      <SkeletonTileGrid count={4} />
      <Card style={styles.gapTop}>
        <EmptyState icon="storefront-outline" title="No stores within 500 m" body="Try another location." actionLabel="Change location" onAction={() => {}} />
      </Card>
      <Card style={styles.gapTop}>
        <ErrorState error={{ code: ERROR_CODES.NETWORK }} onRetry={() => {}} />
      </Card>

      <View style={styles.gapTop}>
        <CartSummaryBar itemCount={3} subtotal={240} onPress={() => {}} />
      </View>

      <BottomSheet visible={sheet} onClose={() => setSheet(false)} title="Bottom sheet" footer={<Button title={t('product.addToCart')} onPress={() => setSheet(false)} />}>
        <AppText>{t('empty.body')}</AppText>
      </BottomSheet>
      <ConfirmDialog
        visible={dialog}
        title="Replace cart?"
        message="Your cart has items from another store."
        destructive
        onCancel={() => setDialog(false)}
        onConfirm={() => setDialog(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap' },
  flex: { flex: 1 },
  gap: { height: spacing.lg },
  gapTop: { marginTop: spacing.md },
  hgap: { width: spacing.md },
});

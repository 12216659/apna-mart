// F7: shopkeeper API rules (dev mock, draft contract), helpers, and key screens.
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import api from '../services/apiClient';
import * as auth from '../services/authService';
import * as shop from '../services/shopService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as stores from '../services/storeService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { orderPickup } from '../testing/shopping';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { NotificationProvider } from '../context/NotificationContext';
import { ToastProvider } from '../components/common';
import ShopOrderDetailsScreen, { primaryAction } from '../screens/shopkeeper/ShopOrderDetailsScreen';
import { signedChange } from '../components/shop/StockAdjustSheet';
import ShopDashboardScreen from '../screens/shopkeeper/ShopDashboardScreen';
import ShopProductsScreen from '../screens/shopkeeper/ShopProductsScreen';
import { rangeFor } from '../screens/shopkeeper/EarningsScreen';
import { toSettingsForm, toStorePatch } from '../screens/shopkeeper/StoreSettingsScreen';
import ShopOrdersScreen from '../screens/shopkeeper/ShopOrdersScreen';
import ProductFormScreen, { productPayload } from '../screens/shopkeeper/ProductFormScreen';
import { productSchema, shopApplicationSchema, storeSettingsSchema } from '../validation/shopSchemas';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.setTimeout(30000); // the dev mock adds ~350 ms per call

const STORE = '2'; // owned by shop_dev
// The app has no stock history screen; the backend still records every change.
const stockHistory = async (id) => {
  const res = await api.get(`/shopkeeper/products/${id}/stock-history`);
  return (res.data ?? res).items;
};
const asCustomer = () => auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
const asShop = () => auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });

/** Customer places a pickup order at the shop; returns the order. */
async function customerOrder() {
  await asCustomer();
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  let c;
  for (const p of items) {
    c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'pickup' }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
  return orderPickup(STORE);
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('access', () => {
  it('only an approved shopkeeper reaches /shopkeeper, and only for their own store', async () => {
    await asCustomer();
    await expect(shop.getDashboard()).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    await auth.logout();
    await auth.login({ identifier: 'shop_pending', password: DEV_PASSWORD });
    await expect(shop.getDashboard()).rejects.toMatchObject({ code: 'NOT_APPROVED' });
    await auth.logout();
    await asShop();
    const d = await shop.getDashboard();
    expect(d.store).toMatchObject({ id: STORE, isOpen: true });
  });

});

describe('orders state machine', () => {
  it('accept → preparing → ready for pickup → pickup OTP verified → collected, then counts in earnings', async () => {
    const placed = await customerOrder();
    const { code } = await orders.getPickupOtp(placed.id); // the customer reads it out at the counter
    await auth.logout();
    await asShop();
    expect((await shop.getOrders({ status: 'new' })).items.map((o) => o.id)).toContain(placed.id);
    let o = await shop.getOrder(placed.id);
    expect(o.allowedActions).toEqual(['accept', 'reject']);
    expect(o.customer.name).toBe('Dev Customer');
    o = await shop.orderAction(placed.id, 'accept');
    expect(o).toMatchObject({ status: 'confirmed', allowedActions: ['start_preparing', 'reject'] });
    await expect(shop.orderAction(placed.id, 'mark_collected')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    o = await shop.orderAction(placed.id, 'start_preparing');
    o = await shop.orderAction(placed.id, 'mark_ready');
    expect(o).toMatchObject({ status: 'ready_for_pickup', allowedActions: [] }); // nothing until the OTP is verified
    o = await shop.verifyPickupOtp(placed.id, code);
    expect(o.allowedActions).toEqual(['mark_collected']);
    o = await shop.orderAction(placed.id, 'mark_collected');
    expect(o).toMatchObject({ status: 'collected', allowedActions: [], payment: { status: 'paid' } });

    const e = await shop.getEarnings(rangeFor('today'));
    expect(e.orders).toBe(1);
    expect(e.gross).toBe(placed.total);
    expect(e.commission).toBe(Math.round(placed.total * e.commissionRate));
    expect(e.net).toBe(e.gross - e.commission);
  });

  it('reject needs a reason, restores stock and tells the customer', async () => {
    const placed = await customerOrder();
    const line = placed.items[0];
    await auth.logout();
    await asShop();
    const before = (await shop.getProduct(line.storeProductId)).availableQuantity;
    await expect(shop.orderAction(placed.id, 'reject', 'x')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await shop.orderAction(placed.id, 'reject', 'Items out of stock');
    expect((await shop.getProduct(line.storeProductId)).availableQuantity).toBe(before + line.quantity);
    const history = await stockHistory(line.storeProductId);
    expect(history[0]).toMatchObject({ reason: 'order_cancelled', change: line.quantity, orderNumber: placed.orderNumber });
    expect(history[1]).toMatchObject({ reason: 'order', change: -line.quantity });
    await auth.logout();
    await asCustomer();
    expect(await orders.getOrder(placed.id)).toMatchObject({ status: 'rejected', rejectReason: 'Items out of stock' });
  });
});

describe('products & stock', () => {
  it('stock never goes negative and every change is in history', async () => {
    await asShop();
    const p = (await shop.getProducts({ status: 'active', pageSize: 50 })).items.find((x) => x.availableQuantity > 0);
    await expect(shop.adjustStock(p.id, { change: -(p.availableQuantity + 1), reason: 'damaged' })).rejects.toMatchObject({ code: 'STOCK_NEGATIVE', details: { available: p.availableQuantity } });
    const up = await shop.adjustStock(p.id, { change: 7, reason: 'restock', note: 'Morning delivery' });
    expect(up.availableQuantity).toBe(p.availableQuantity + 7);
    expect((await stockHistory(p.id))[0]).toMatchObject({ change: 7, reason: 'restock', note: 'Morning delivery', balance: up.availableQuantity });
  });

  it('price and visibility changes reach customers; catalogue details are locked', async () => {
    await asShop();
    const p = (await shop.getProducts({ q: 'milk' })).items[0];
    await expect(shop.updateProduct(p.id, { name: 'Renamed' })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(shop.updateProduct(p.id, { price: 50, mrp: 40 })).rejects.toMatchObject({ fieldErrors: { mrp: expect.any(String) } });
    await shop.updateProduct(p.id, { price: 27 });
    await auth.logout();
    await asCustomer();
    expect((await stores.getStoreProduct(STORE, p.productId, DEV_AREA)).price).toBe(27);
    await auth.logout();
    await asShop();
    await shop.updateProduct(p.id, { isActive: false });
    await auth.logout();
    await asCustomer();
    await expect(stores.getStoreProduct(STORE, p.productId, DEV_AREA)).rejects.toMatchObject({ status: 404 });
  });

  it('a shop-created product is sold to customers with its opening stock', async () => {
    await asShop();
    const created = await shop.createProduct({ name: 'Homemade Pickle', unitLabel: '250 g', categoryId: 'cat_oil', price: 120, mrp: 150, stock: 12 });
    expect(created).toMatchObject({ isCustom: true, availableQuantity: 12, price: 120, isActive: true });
    await auth.logout();
    await asCustomer();
    const found = (await stores.getStoreProducts(STORE, DEV_AREA, { q: 'pickle' })).items;
    expect(found.map((x) => x.name)).toContain('Homemade Pickle');
  });

  it('products can be filtered by several categories at once', async () => {
    await asShop();
    const ids = async (categoryId) => (await shop.getProducts({ categoryId, pageSize: 500 })).items.map((p) => p.id).sort();
    const veg = await ids('cat_veg');
    const dairy = await ids('cat_dairy');
    expect(veg.length && dairy.length).toBeTruthy();
    expect(await ids('cat_veg,cat_dairy')).toEqual([...veg, ...dairy].sort());
  });
});

describe('store settings', () => {
  it('closing the store and changing fees are visible to customers; one method must stay on', async () => {
    await asShop();
    const s = await shop.getStore();
    expect(s.hours).toHaveLength(7);
    await expect(shop.updateStore({ delivery: { available: false, fee: 0, description: '' }, pickup: { available: false, instructions: '' } })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await shop.updateStore({ isOpen: false, delivery: { available: true, fee: 15, description: 'By our staff' } });
    await auth.logout();
    await asCustomer();
    const seen = await stores.getStore(STORE, DEV_AREA);
    expect(seen).toMatchObject({ isOpen: false, delivery: { fee: 15, feeLabel: '₹15 delivery fee', description: 'By our staff' } });
  });
});

describe('helpers & schemas', () => {
  it('primary action is the forward step; reject is separate', () => {
    expect(primaryAction(['accept', 'reject'])).toBe('accept');
    expect(primaryAction(['start_preparing', 'reject'])).toBe('start_preparing');
    expect(primaryAction(['reject'])).toBeNull();
    expect(primaryAction([])).toBeNull();
  });

  it('stock change sign follows add/remove', () => {
    expect(signedChange({ amount: 5, direction: 'add' })).toBe(5);
    expect(signedChange({ amount: 5, direction: 'remove' })).toBe(-5);
  });

  it('earnings ranges are inclusive local days', () => {
    const now = new Date(2026, 11, 3, 15, 0);
    expect(rangeFor('today', now)).toEqual({ from: '2026-12-03', to: '2026-12-03' });
    expect(rangeFor('week', now)).toEqual({ from: '2026-11-27', to: '2026-12-03' });
  });

  it('store settings form round-trips to the PATCH body', () => {
    const store = {
      name: 'Fresh Mart',
      phone: '+919000000002',
      minOrderAmount: 199,
      hours: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({ day, open: '08:00', close: '23:00', closed: false })),
      delivery: { available: true, fee: 0, description: 'x' },
      pickup: { available: true, instructions: 'y' },
    };
    const parsed = storeSettingsSchema.parse(toSettingsForm(store));
    expect(toStorePatch(parsed)).toMatchObject({ phone: '+919000000002', minOrderAmount: 199, delivery: { available: true, fee: 0 }, pickup: { instructions: 'y' } });
    const bad = toSettingsForm({ ...store, hours: store.hours.map((h) => ({ ...h, open: '23:30', close: '08:00' })) });
    expect(storeSettingsSchema.safeParse(bad).success).toBe(false);
  });

  it('product form validates numbers and only sends allowed fields', () => {
    const form = { name: 'Rice', brand: '', unitLabel: '1 kg', categoryId: 'cat_staples', price: '60', mrp: '50', description: '', stock: '3', lowStockThreshold: '5', isActive: true };
    expect(productSchema(true).safeParse(form).success).toBe(false); // MRP below price
    const ok = productSchema(true).parse({ ...form, mrp: '' });
    expect(ok).toMatchObject({ price: 60, mrp: null, stock: 3 });
    expect(Object.keys(productPayload(ok, { creating: false, isCustom: false })).sort()).toEqual(['description', 'isActive', 'lowStockThreshold', 'mrp', 'price', 'unitLabel']);
    expect(productPayload(ok, { creating: false, isCustom: false, saved: { availableQuantity: 5 } }).stockChange).toBe(-2);
    expect(productPayload(ok, { creating: false, isCustom: false, saved: { availableQuantity: 3 } })).not.toHaveProperty('stockChange');
    expect(productPayload(ok, { creating: true, isCustom: true })).toMatchObject({ name: 'Rice', stock: 3, brand: null });
  });

  it('the store application needs store details and a service range, and has no credential fields', () => {
    const r = shopApplicationSchema.safeParse({ fullName: 'Ravi K', phone: '9876543210', email: 'bad', storeName: 'R', storeCategories: [], state: '', city: '', cityName: '', area: '', addressLine1: '', addressLine2: '', pincode: '012345', gstin: 'x', fssai: '' });
    const fields = r.error.issues.map((i) => i.path[0]);
    expect(fields).toEqual(expect.arrayContaining(['email', 'storeName', 'storeCategories', 'state', 'city', 'area', 'addressLine1', 'pincode', 'serviceRadiusMetres', 'gstin']));
    expect(Object.keys(shopApplicationSchema.shape)).not.toEqual(expect.arrayContaining(['username']));
    expect(Object.keys(shopApplicationSchema.shape).some((k) => /password|username/i.test(k))).toBe(false);
  });
});

const providers = ({ children }) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LanguageProvider>
        <AuthProvider>
          <LocationProvider>
            <CartProvider>
              <NotificationProvider>
                <ToastProvider>{children}</ToastProvider>
              </NotificationProvider>
            </CartProvider>
          </LocationProvider>
        </AuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
describe('ShopOrderDetailsScreen', () => {
  it('shows only allowed actions and accepts the order', async () => {
    const placed = await customerOrder();
    await auth.logout();
    await asShop();
    await render(<ShopOrderDetailsScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} route={{ params: { orderId: placed.id } }} />, { wrapper: providers });
    const accept = await screen.findByTestId('order-accept', {}, { timeout: 8000 });
    expect(screen.getByTestId('order-reject')).toBeTruthy();
    expect(screen.queryByTestId('order-mark_ready')).toBeNull();
    await act(async () => {
      fireEvent.press(accept);
    });
    expect(await screen.findByTestId('order-start_preparing', {}, { timeout: 8000 })).toBeTruthy();
    await waitFor(async () => expect((await shop.getOrder(placed.id)).status).toBe('confirmed'));
  });
});

describe('new orders on the shop home', () => {
  const press = (node) => act(async () => fireEvent.press(node));

  it('shows the bell count and an alert strip that opens New orders', async () => {
    await customerOrder();
    await auth.logout();
    await asShop();
    const nav = { navigate: jest.fn(), goBack: jest.fn() };
    await render(<ShopDashboardScreen navigation={nav} />, { wrapper: providers });
    const strip = await screen.findByTestId('shop-new-orders-alert', {}, { timeout: 8000 });
    expect(screen.getByText('1 new order waiting')).toBeTruthy();
    await press(strip);
    expect(nav.navigate).toHaveBeenCalledWith('ShopOrders', { tab: 'new' });
    await waitFor(() => expect(screen.getByLabelText('Notifications, 1 unread')).toBeTruthy(), { timeout: 8000 });
    await press(screen.getByTestId('shop-notifications'));
    expect(nav.navigate).toHaveBeenCalledWith('Notifications');
  });

  it('the New orders and In progress cards always open their own list, whatever tab was open before', async () => {
    await asShop();
    // Dashboard and Orders, switching like the tab bar does.
    const Shop = () => {
      const [at, setAt] = useState({ name: 'ShopDashboard' });
      const navigation = { navigate: (name, params) => setAt({ name, params }), setParams: (params) => setAt((x) => ({ ...x, params: { ...x.params, ...params } })) };
      const [lastOrders, setLastOrders] = useState();
      if (at.name === 'ShopOrders' && at !== lastOrders) setLastOrders(at);
      return (
        <>
          <ShopDashboardScreen navigation={navigation} />
          {lastOrders ? <ShopOrdersScreen navigation={navigation} route={lastOrders} /> : null}
        </>
      );
    };
    await render(<Shop />, { wrapper: providers });
    const opened = () => screen.getAllByRole('tab').filter((x) => x.props.accessibilityState.selected).map((x) => within(x).getByText(/./).props.children);
    for (const [card, label] of [['stat-new', 'New'], ['stat-active', 'Active']]) {
      await press(await screen.findByTestId(card, {}, { timeout: 8000 }));
      expect(opened()).toEqual([label]);
      await press(screen.getByRole('tab', { name: 'Completed' }));
      expect(opened()).toEqual(['Completed']);
      await press(screen.getByTestId(card));
      expect(opened()).toEqual([label]);
    }
  });

  it('shows no strip when no orders are waiting', async () => {
    await asShop();
    await render(<ShopDashboardScreen navigation={{ navigate: jest.fn() }} />, { wrapper: providers });
    await screen.findByTestId('shop-status-card', {}, { timeout: 8000 });
    expect(screen.queryByTestId('shop-new-orders-alert')).toBeNull();
    expect(screen.getByTestId('shop-notifications')).toBeTruthy();
  });
});

describe('stock without an Inventory tab', () => {
  const navigation = () => ({ navigate: jest.fn(), goBack: jest.fn() });
  // Like the app's navigator: the form opens only once the shopkeeper's session is loaded.
  const EditForm = ({ id }) => (useAuth().user ? <ProductFormScreen navigation={navigation()} route={{ params: { id } }} /> : null);
  const press = (node) => act(async () => fireEvent.press(node));
  const addStock = async (amount) => {
    await act(async () => fireEvent.changeText(await screen.findByTestId('adjust-amount'), amount));
    await press(screen.getByTestId('adjust-save'));
  };

  it('A low-stock row on the dashboard restocks in place', async () => {
    await asShop();
    const worst = (await shop.getDashboard()).lowStock[0];
    const nav = navigation();
    await render(<ShopDashboardScreen navigation={nav} />, { wrapper: providers });
    await press((await screen.findAllByText(worst.name, {}, { timeout: 8000 }))[0]);
    await addStock('9');
    await waitFor(async () => expect((await shop.getProduct(worst.id)).availableQuantity).toBe(worst.availableQuantity + 9), { timeout: 8000 });
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('Products opened from the dashboard lists only low and out-of-stock items', async () => {
    await asShop();
    const all = (await shop.getProducts({ pageSize: 500 })).items;
    const low = all.filter((p) => p.isLowStock);
    const fine = all.find((p) => p.isActive && !p.isLowStock);
    await render(<ShopProductsScreen navigation={navigation()} route={{ params: { filter: 'lowOrOut' } }} />, { wrapper: providers });
    expect(await screen.findByTestId(`product-edit-${low[0].id}`, {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.queryByTestId(`product-edit-${fine.id}`)).toBeNull();
    await press(screen.getByTestId('product-add')); // a new product must not stay hidden by this filter
    expect(screen.queryByTestId('product-filter-lowOrOut')).toBeNull();
  });

  it('Adjust stock on the edit form keeps the price being typed', async () => {
    await asShop();
    const p = (await shop.getProducts({ stock: 'in', pageSize: 1 })).items[0];
    await render(<EditForm id={p.id} />, { wrapper: providers });
    await screen.findByTestId('pf-price', {}, { timeout: 8000 });
    await waitFor(() => expect(screen.getByTestId('pf-price').props.value).toBe(String(p.price)));
    await act(async () => fireEvent.changeText(screen.getByTestId('pf-price'), '1'));
    await press(screen.getByTestId('pf-adjust-stock'));
    await addStock('4');
    await waitFor(() => expect(screen.queryByTestId('adjust-save')).toBeNull(), { timeout: 8000 });
    expect((await shop.getProduct(p.id)).availableQuantity).toBe(p.availableQuantity + 4);
    expect(screen.getByTestId('pf-price').props.value).toBe('1');
  });
});

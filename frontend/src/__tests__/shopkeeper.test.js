// F7: shopkeeper API rules (dev mock, draft contract), helpers, and key screens.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as shop from '../services/shopService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as stores from '../services/storeService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../components/common';
import ShopOrderDetailsScreen, { primaryAction } from '../screens/shopkeeper/ShopOrderDetailsScreen';
import { signedChange } from '../screens/shopkeeper/ShopInventoryScreen';
import { rangeFor } from '../screens/shopkeeper/EarningsScreen';
import { toSettingsForm, toStorePatch } from '../screens/shopkeeper/StoreSettingsScreen';
import { productPayload } from '../screens/shopkeeper/ProductFormScreen';
import { productSchema, shopRegisterSchema, storeSettingsSchema } from '../validation/shopSchemas';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.setTimeout(30000); // the dev mock adds ~350 ms per call

const STORE = 'st_dev2'; // owned by shop_dev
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
  const preview = await orders.getCheckoutPreview({ fulfilment: 'pickup' });
  return orders.placeOrder({ fulfilment: 'pickup', paymentMethod: 'cod', expectedTotal: preview.total }, `k-${Math.random()}`);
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

  it('registration creates a pending shopkeeper and needs a store pin', async () => {
    const base = { fullName: 'New Shop Owner', username: 'newshop1', phone: '+919876500001', password: 'Secret123' };
    await expect(shop.registerShop({ ...base, store: { name: 'Corner Kirana', category: 'grocery', address: '12 Main Road, Ameerpet, Hyderabad' } })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      fieldErrors: { storeLocation: expect.any(String) },
    });
    const otp = await shop.registerShop({ ...base, store: { name: 'Corner Kirana', category: 'grocery', address: '12 Main Road, Ameerpet, Hyderabad', latitude: 17.437, longitude: 78.448 } });
    expect(otp.verificationId).toBeTruthy();
    await expect(shop.registerShop({ ...base, phone: '+919876500002', store: { name: 'X Store', category: 'grocery', address: '12 Main Road, Hyderabad', latitude: 1, longitude: 1 } })).rejects.toMatchObject({
      code: 'USERNAME_TAKEN',
    });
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
    const history = (await shop.getStockHistory(line.storeProductId)).items;
    expect(history[0]).toMatchObject({ reason: 'order_cancelled', change: line.quantity, orderNumber: placed.orderNumber });
    expect(history[1]).toMatchObject({ reason: 'order', change: -line.quantity });
    await auth.logout();
    await asCustomer();
    expect(await orders.getOrder(placed.id)).toMatchObject({ status: 'rejected', rejectReason: 'Items out of stock' });
  });
});

describe('products & inventory', () => {
  it('stock never goes negative and every change is in history', async () => {
    await asShop();
    const p = (await shop.getProducts({ status: 'active', pageSize: 50 })).items.find((x) => x.availableQuantity > 0);
    await expect(shop.adjustStock(p.id, { change: -(p.availableQuantity + 1), reason: 'damaged' })).rejects.toMatchObject({ code: 'STOCK_NEGATIVE', details: { available: p.availableQuantity } });
    const up = await shop.adjustStock(p.id, { change: 7, reason: 'restock', note: 'Morning delivery' });
    expect(up.availableQuantity).toBe(p.availableQuantity + 7);
    expect((await shop.getStockHistory(p.id)).items[0]).toMatchObject({ change: 7, reason: 'restock', note: 'Morning delivery', balance: up.availableQuantity });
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
    expect(Object.keys(productPayload(ok, { creating: false, isCustom: false })).sort()).toEqual(['isActive', 'lowStockThreshold', 'mrp', 'price']);
    expect(productPayload(ok, { creating: true, isCustom: true })).toMatchObject({ name: 'Rice', stock: 3, brand: null });
  });

  it('registration needs a store type and address', () => {
    const r = shopRegisterSchema.safeParse({ fullName: 'Ravi K', username: 'ravi_k', phone: '9876543210', password: 'Secret123', confirmPassword: 'Secret123', storeName: 'R', storeCategory: '', storeAddress: 'short' });
    const fields = r.error.issues.map((i) => i.path[0]);
    expect(fields).toEqual(expect.arrayContaining(['storeName', 'storeCategory', 'storeAddress']));
  });
});

describe('ShopOrderDetailsScreen', () => {
  const providers = ({ children }) => (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LanguageProvider>
          <AuthProvider>
            <LocationProvider>
              <CartProvider>
                <ToastProvider>{children}</ToastProvider>
              </CartProvider>
            </LocationProvider>
          </AuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );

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

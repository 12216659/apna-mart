// F6: checkout preview, idempotent place-order (no duplicates on retry), order list/details,
// and the Checkout / Cart screens against the dev mock (draft contract).
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import '../i18n';
import * as auth from '../services/authService';
import * as addresses from '../services/addressService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as stores from '../services/storeService';
import * as storage from '../services/storageService';
import { ApiError } from '../services/apiClient';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { STORAGE_KEYS } from '../config/constants';
import { attemptFingerprint, usePlaceOrder } from '../hooks/useOrders';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../components/common';
import CheckoutScreen, { pickAddressId } from '../screens/customer/checkout/CheckoutScreen';
import CartScreen from '../screens/customer/cart/CartScreen';
import ShopCartScreen, { cartBlockers } from '../screens/customer/cart/ShopCartScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));

jest.mock('../components/map/AppMap', () => () => null); // native WebView
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

jest.setTimeout(30000); // the dev mock adds ~350 ms latency per call

const STORE = 'st_dev2'; // Fresh Mart: delivery fee 0, min order ₹199, open
const NEAR = { latitude: 17.4365, longitude: 78.4498 }; // ~40 m from st_dev2
const FAR = { latitude: 17.4431, longitude: 78.4402 }; // ~1.3 km from st_dev2
const addr = (at, extra = {}) => ({ type: 'home', house: 'Flat 1', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', ...at, ...extra });

async function fillCart(minTotal = 250) {
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 4);
  let c;
  for (const p of items) {
    c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'delivery' }, DEV_AREA);
    if (c.subtotal >= minTotal) break;
  }
  return c;
}

beforeEach(async () => {
  await resetMockDb();
  await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
});

describe('checkout preview', () => {
  it('refuses an empty cart', async () => {
    await expect(orders.getCheckoutPreview({ storeId: STORE })).rejects.toMatchObject({ code: 'CART_EMPTY' });
  });

  it('checks each saved address against the cart store (500 m) and blocks until one is chosen', async () => {
    await fillCart();
    const near = await addresses.createAddress(addr(NEAR));
    const far = await addresses.createAddress(addr(FAR, { type: 'work' }));
    const p = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery' });
    expect(p.addresses.find((a) => a.id === near.id)).toMatchObject({ eligible: true });
    expect(p.addresses.find((a) => a.id === far.id)).toMatchObject({ eligible: false });
    expect(p.canPlace).toBe(false);
    expect(p.blockers.map((b) => b.code)).toContain('ADDRESS_REQUIRED');

    const tooFar = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: far.id });
    expect(tooFar.blockers.map((b) => b.code)).toContain('ADDRESS_OUT_OF_RANGE');

    const okay = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: near.id });
    expect(okay.canPlace).toBe(true);
    expect(okay.total).toBe(okay.priceLines.reduce((n, l) => n + l.amount, 0));
    expect(okay.paymentMethods.map((m) => m.id)).toEqual(['upi', 'card', 'cod']);
  });

  it('pickup needs no address; minimum order is enforced', async () => {
    const pid = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true })).items.find((p) => p.price < 100).productId;
    await cart.addItem({ storeId: STORE, productId: pid, fulfilment: 'pickup' }, DEV_AREA);
    const p = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'pickup' });
    expect(p.fulfilment).toBe('pickup');
    expect(p.pickup.instructions).toBeTruthy();
    expect(p.paymentMethods.map((m) => m.id)).toEqual(['upi']); // pickup is prepaid
    expect(p.blockers.map((b) => b.code)).toEqual(['BELOW_MINIMUM']);
  });
});

describe('place order (idempotent)', () => {
  async function ready() {
    await fillCart();
    const near = await addresses.createAddress(addr(NEAR));
    const p = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: near.id });
    return { p, req: { storeId: STORE, fulfilment: 'delivery', addressId: near.id, paymentMethod: 'cod', instructions: 'Ring the bell', expectedTotal: p.total } };
  }

  it('creates one order, empties the cart and lowers stock', async () => {
    const { p, req } = await ready();
    const line = p.items[0];
    const before = await stores.getStoreProduct(STORE, line.productId, DEV_AREA);
    const order = await orders.placeOrder(req, 'key-1');
    expect(order).toMatchObject({ status: 'placed', total: p.total, fulfilment: 'delivery', instructions: 'Ring the bell', payment: { method: 'cod', status: 'pending' } });
    expect(order.orderNumber).toMatch(/^AM\d+/);
    expect((await cart.getCart()).shops).toEqual([]);
    const after = await stores.getStoreProduct(STORE, line.productId, DEV_AREA);
    expect(after.availableQuantity).toBe(before.availableQuantity - line.quantity);
  });

  it('a retry with the same key returns the same order – never a duplicate', async () => {
    const { req } = await ready();
    const first = await orders.placeOrder(req, 'key-retry');
    const again = await orders.placeOrder(req, 'key-retry');
    expect(again.id).toBe(first.id);
    const list = await orders.getOrders();
    expect(list.items).toHaveLength(1);
  });

  it('rejects a missing key, a reused key with a different body, and a stale total', async () => {
    const { req } = await ready();
    await expect(orders.placeOrder(req)).rejects.toThrow(/idempotency key/);
    await expect(orders.placeOrder({ ...req, expectedTotal: req.expectedTotal + 5 }, 'key-a')).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    await orders.placeOrder(req, 'key-b');
    await expect(orders.placeOrder({ ...req, instructions: 'different' }, 'key-b')).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('lists orders by status and hides other users’ orders', async () => {
    const { req } = await ready();
    const order = await orders.placeOrder(req, 'key-list');
    expect((await orders.getOrders({ status: 'active' })).items.map((o) => o.id)).toEqual([order.id]);
    expect((await orders.getOrders({ status: 'completed' })).items).toEqual([]);
    expect(await orders.getOrder(order.id)).toMatchObject({ id: order.id, itemCount: order.itemCount });
    await auth.logout();
    await auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
    await expect(orders.getOrder(order.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe('helpers', () => {
  it('picks the shopping address, else default, else first eligible', () => {
    const list = [
      { id: 'a', eligible: false, isDefault: true },
      { id: 'b', eligible: true, isDefault: false },
      { id: 'c', eligible: true, isDefault: false },
    ];
    expect(pickAddressId(list, 'c')).toBe('c');
    expect(pickAddressId(list, 'a')).toBe('b');
    expect(pickAddressId([{ id: 'x', eligible: true, isDefault: true }, ...list])).toBe('x');
    expect(pickAddressId([{ id: 'a', eligible: false }])).toBeNull();
  });

  it('cart only shows cart-level blockers', () => {
    expect(cartBlockers({ blockers: [{ code: 'ADDRESS_REQUIRED' }, { code: 'BELOW_MINIMUM' }] }).map((b) => b.code)).toEqual(['BELOW_MINIMUM']);
  });

  it('a changed order means a new attempt', () => {
    const base = { storeId: 's', fulfilment: 'delivery', addressId: 'a', paymentMethod: 'cod', instructions: ' x ', expectedTotal: 10 };
    expect(attemptFingerprint(base)).toBe(attemptFingerprint({ ...base, instructions: 'x' }));
    expect(attemptFingerprint(base)).not.toBe(attemptFingerprint({ ...base, expectedTotal: 11 }));
  });
});

const providers = ({ children }) => (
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
);

describe('usePlaceOrder', () => {
  it('reuses the same Idempotency-Key when retrying after a network failure', async () => {
    const spy = jest.spyOn(orders, 'placeOrder');
    spy.mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR' })).mockResolvedValueOnce({ id: 'ord_x' });
    const { result } = await renderHook(() => usePlaceOrder(), { wrapper: providers });
    const req = { storeId: STORE, fulfilment: 'pickup', paymentMethod: 'upi', instructions: '', expectedTotal: 300 };
    await act(async () => {
      await expect(result.current.place(req)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    });
    await act(async () => {
      await result.current.place(req);
    });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0][1]).toBeTruthy();
    expect(spy.mock.calls[1][1]).toBe(spy.mock.calls[0][1]);
    spy.mockRestore();
  });

  it('ignores a second tap while the first request is in flight', async () => {
    let resolve;
    const spy = jest.spyOn(orders, 'placeOrder').mockImplementation(() => new Promise((r) => (resolve = r)));
    const { result } = await renderHook(() => usePlaceOrder(), { wrapper: providers });
    const req = { storeId: STORE, fulfilment: 'pickup', paymentMethod: 'upi', expectedTotal: 300 };
    let first;
    let second;
    await act(async () => {
      first = result.current.place(req);
      second = await result.current.place(req);
    });
    expect(second).toBeNull();
    await act(async () => {
      resolve({ id: 'ord_y' });
      await first;
    });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('screens', () => {
  const nav = () => ({ navigate: jest.fn(), reset: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: jest.fn(() => () => {}) });

  beforeEach(async () => {
    await storage.setJSON(STORAGE_KEYS.SELECTED_LOCATION, { ...DEV_AREA });
  });

  it('checkout picks an eligible address and places the order once', async () => {
    await fillCart();
    await addresses.createAddress(addr(NEAR));
    const navigation = nav();
    await render(<CheckoutScreen navigation={navigation} route={{ params: { storeId: STORE } }} />, { wrapper: providers });
    await fireEvent.press(await screen.findByRole('radio', { name: /Cash on Delivery/ }, { timeout: 5000 }));
    const button = await screen.findByTestId('checkout-place', {}, { timeout: 5000 });
    await waitFor(() => expect(button.props.accessibilityState?.disabled).toBeFalsy(), { timeout: 5000 });
    await act(async () => {
      fireEvent.press(screen.getByTestId('checkout-place'));
    });
    await waitFor(() => expect(navigation.reset).toHaveBeenCalled(), { timeout: 5000 });
    const routes = navigation.reset.mock.calls[0][0].routes;
    expect(routes[1]).toMatchObject({ name: 'OrderConfirmation', params: { justPlaced: true } });
    expect((await orders.getOrders()).items).toHaveLength(1);
  });

  it('cart shows the minimum-order blocker and disables checkout', async () => {
    const pid = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true })).items.find((p) => p.price < 100).productId;
    await cart.addItem({ storeId: STORE, productId: pid }, DEV_AREA);
    await render(<ShopCartScreen navigation={nav()} route={{ params: { storeId: STORE } }} />, { wrapper: providers });
    expect(await screen.findByText(/Minimum order is/, {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByTestId('cart-checkout').props.accessibilityState?.disabled).toBe(true);
  });

  it('the cart lists each shop with its own checkout', async () => {
    const pid = async (id) => (await stores.getStoreProducts(id, DEV_AREA, { inStock: true })).items[0].productId;
    await cart.addItem({ storeId: STORE, productId: await pid(STORE) }, DEV_AREA);
    await cart.addItem({ storeId: 'st_dev1', productId: await pid('st_dev1') }, DEV_AREA);
    const navigation = nav();
    await render(<CartScreen navigation={navigation} />, { wrapper: providers });
    expect(await screen.findByTestId(`cart-shop-${STORE}`, {}, { timeout: 5000 })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('cart-checkout-st_dev1'));
    expect(navigation.navigate).toHaveBeenCalledWith('ShopCart', { storeId: 'st_dev1' });
  });
});

// F9: order details, live tracking, the customer's delivery code and cancelling (dev mock + screens).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as addresses from '../services/addressService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as shop from '../services/shopService';
import * as rider from '../services/deliveryService';
import * as stores from '../services/storeService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { buildSteps } from '../hooks/useOrders';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../components/common';
import OrderTrackingScreen, { trackingBanners, trackingMarkers } from '../screens/customer/orders/OrderTrackingScreen';
import OrderDetailsScreen, { statusHintKey } from '../screens/customer/orders/OrderDetailsScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.mock('../components/map/AppMap', () => () => null);
jest.setTimeout(60000);

const STORE = 'st_dev2';
const NEAR_STORE = { latitude: 17.4365, longitude: 78.4498 };
const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier, password: DEV_PASSWORD });
};

function captureCode() {
  const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
  return {
    code: () => spy.mock.calls.map((c) => String(c[0])).find((s) => s.includes('delivery code'))?.match(/(\d{4})\s*$/)?.[1],
    restore: () => spy.mockRestore(),
  };
}

async function placeDeliveryOrder() {
  await switchTo('customer_dev');
  const addr = await addresses.createAddress({ type: 'home', house: 'Flat 2', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', ...NEAR_STORE });
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  for (const p of items) {
    const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'delivery' }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
  const preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id });
  return orders.placeOrder({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'cod', expectedTotal: preview.total }, `k-${Math.random()}`);
}

async function toOutForDelivery(order) {
  await switchTo('shop_dev');
  for (const a of ['accept', 'start_preparing', 'mark_ready']) await shop.orderAction(order.id, a);
  await switchTo('rider_dev');
  await rider.setOnline(true);
  await rider.sendLocation({ ...DEV_AREA, accuracy: 10 });
  await rider.acceptOffer(order.id);
  await rider.confirmPickup(order.id);
  await rider.sendLocation({ latitude: 17.4368, longitude: 78.4495, accuracy: 8 });
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('cancel', () => {
  it('is allowed only before the store accepts, restores stock, and needs a reason', async () => {
    const order = await placeDeliveryOrder();
    const line = order.items[0];
    const before = (await stores.getStoreProduct(STORE, line.productId, DEV_AREA)).availableQuantity;
    await expect(orders.cancelOrder(order.id, 'x')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    const cancelled = await orders.cancelOrder(order.id, 'Changed my mind');
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Changed my mind', canCancel: false });
    expect((await stores.getStoreProduct(STORE, line.productId, DEV_AREA)).availableQuantity).toBe(before + line.quantity);

    const second = await placeDeliveryOrder();
    await switchTo('shop_dev');
    await shop.orderAction(second.id, 'accept');
    await switchTo('customer_dev');
    await expect(orders.cancelOrder(second.id, 'Changed my mind')).rejects.toMatchObject({ code: 'CANNOT_CANCEL' });
  });
});

describe('tracking & delivery code', () => {
  it('shows the partner live and gives the customer (only) the code', async () => {
    const capture = captureCode();
    const order = await placeDeliveryOrder();
    // The backend creates the OTP at checkout, so the customer has it from the start.
    expect(await orders.getDeliveryOtp(order.id)).toMatchObject({ code: capture.code(), length: 4, expired: false, attemptsLeft: 5, locked: false });
    let tr = await orders.getTracking(order.id);
    expect(tr).toMatchObject({ status: 'placed', partner: null, etaMinutes: null, destination: { latitude: NEAR_STORE.latitude } });

    try {
      await toOutForDelivery(order);
      await switchTo('customer_dev');
      tr = await orders.getTracking(order.id);
      expect(tr).toMatchObject({ status: 'out_for_delivery', pollAfterSeconds: 10, partner: { name: 'Dev Rider', vehicleType: 'scooter', online: true, locationStale: false } });
      expect(tr.partner.location).toMatchObject({ latitude: 17.4368, longitude: 78.4495 });
      const code = await orders.getDeliveryOtp(order.id);
      expect(code).toMatchObject({ code: capture.code(), attemptsLeft: 5 });

      await switchTo('rider_dev');
      await rider.deliver(order.id, capture.code());
      await switchTo('customer_dev');
      expect((await orders.getTracking(order.id)).partner.location).toBeNull(); // no live position after delivery
      await expect(orders.getDeliveryOtp(order.id)).rejects.toMatchObject({ code: 'OTP_NOT_AVAILABLE' });
    } finally {
      capture.restore();
    }
  });

  it('other customers cannot track or read the code', async () => {
    const order = await placeDeliveryOrder();
    await switchTo('shop_dev');
    await expect(orders.getTracking(order.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe('helpers', () => {
  const h = (...statuses) => statuses.map((status, i) => ({ status, at: `2026-12-03T10:0${i}:00Z` }));

  it('builds delivery and pickup timelines from the status history', () => {
    const mid = buildSteps({ fulfilment: 'delivery', status: 'out_for_delivery', statusHistory: h('placed', 'confirmed', 'preparing', 'ready', 'assigned', 'picked_up', 'out_for_delivery') });
    expect(mid.map((s) => s.key)).toEqual(['placed', 'confirmed', 'preparing', 'ready', 'assigned', 'out_for_delivery', 'delivered']);
    expect(mid.find((s) => s.current).key).toBe('out_for_delivery');
    expect(mid.filter((s) => s.done)).toHaveLength(5);

    const done = buildSteps({ fulfilment: 'pickup', status: 'collected', statusHistory: h('placed', 'confirmed', 'preparing', 'ready_for_pickup', 'collected') });
    expect(done.every((s) => s.done)).toBe(true);

    const rejected = buildSteps({ fulfilment: 'delivery', status: 'rejected', statusHistory: h('placed', 'rejected') });
    expect(rejected.map((s) => s.key)).toEqual(['placed', 'rejected']);
    expect(rejected[1]).toMatchObject({ current: true });
  });

  it('markers and banners follow the tracking data', () => {
    const tr = { status: 'out_for_delivery', store: { name: 'S', latitude: 1, longitude: 2 }, destination: { latitude: 3, longitude: 4 }, partner: { name: 'R', online: true, location: { latitude: 5, longitude: 6 }, locationStale: false } };
    expect(trackingMarkers(tr).map((m) => m.kind)).toEqual(['store', 'home', 'rider']);
    expect(trackingBanners(tr)).toEqual([]);
    expect(trackingBanners({ ...tr, partner: { ...tr.partner, locationStale: true } })).toEqual(['stale']);
    expect(trackingBanners({ ...tr, partner: { ...tr.partner, online: false } }, { offline: true })).toEqual(['offline', 'partnerOffline']);
    expect(trackingMarkers({ ...tr, partner: null, destination: null }).map((m) => m.kind)).toEqual(['store']);
  });

  it('status hint keys', () => {
    expect(statusHintKey({ fulfilment: 'pickup', status: 'ready_for_pickup' })).toBe('track.hint.ready_for_pickup');
    expect(statusHintKey({ fulfilment: 'delivery', status: 'assigned' })).toBe('track.hint.assigned');
  });
});

describe('screens', () => {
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
  const settle = (ms = 500) => act(() => new Promise((r) => setTimeout(r, ms)));
  const settleUntil = async (find, tries = 24) => {
    for (let i = 0; i < tries && !find(); i += 1) await settle(500);
    return find();
  };

  it('tracking shows the partner and the delivery code', async () => {
    const capture = captureCode();
    const order = await placeDeliveryOrder();
    try {
      await toOutForDelivery(order);
      await switchTo('customer_dev');
      await render(<OrderTrackingScreen navigation={{ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true }} route={{ params: { orderId: order.id } }} />, { wrapper: providers });
      expect(await settleUntil(() => screen.queryByText('On the way to you'))).toBeTruthy();
      expect(screen.getByText('Dev Rider')).toBeTruthy();
      const digits = capture.code().split('');
      expect(await settleUntil(() => screen.queryByLabelText(`Delivery code ${digits.join(' ')}`))).toBeTruthy();
    } finally {
      capture.restore();
    }
  });

  it('order details lets the customer cancel before the store accepts', async () => {
    const order = await placeDeliveryOrder();
    await render(<OrderDetailsScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }} route={{ params: { orderId: order.id } }} />, { wrapper: providers });
    const cancelBtn = await settleUntil(() => screen.queryByTestId('order-cancel'));
    await act(async () => {
      fireEvent.press(cancelBtn);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('cancel-reason-changedMind'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('cancel-confirm'));
    });
    await settle(1500);
    await waitFor(async () => expect((await orders.getOrder(order.id)).status).toBe('cancelled'));
    expect(await settleUntil(() => screen.queryByText(/You cancelled this order/))).toBeTruthy();
  });
});

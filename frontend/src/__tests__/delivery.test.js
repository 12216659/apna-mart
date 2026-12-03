// F8: delivery-partner API rules (dev mock, draft contract), helpers, and the active delivery screen.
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
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../components/common';
import ActiveDeliveryScreen from '../screens/delivery/ActiveDeliveryScreen';
import { mapsUrl } from '../components/delivery/AssignmentView';
import { partnerRegisterSchema } from '../validation/deliverySchemas';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
// The destination preview map is not under test here.
jest.mock('../components/map/AppMap', () => () => null);
jest.setTimeout(60000); // the dev mock adds ~350 ms per call

const STORE = 'st_dev2';
const NEAR_STORE = { latitude: 17.4365, longitude: 78.4498 };
const login = (identifier) => auth.login({ identifier, password: DEV_PASSWORD });
const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await login(identifier);
};

/** Captures the dev-console delivery code (what the customer would read out). */
function captureCode() {
  const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
  return {
    code: () => {
      const line = spy.mock.calls.map((c) => String(c[0])).find((s) => s.includes('delivery code'));
      return line?.match(/(\d{4})\s*$/)?.[1];
    },
    restore: () => spy.mockRestore(),
  };
}

/** Customer delivery order at Fresh Mart → shop accepts, prepares, marks ready. */
async function readyDeliveryOrder() {
  await switchTo('customer_dev');
  const addr = await addresses.createAddress({ type: 'home', house: 'Flat 2', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', ...NEAR_STORE });
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  for (const p of items) {
    const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'delivery' }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
  const preview = await orders.getCheckoutPreview({ fulfilment: 'delivery', addressId: addr.id });
  const order = await orders.placeOrder({ fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'cod', instructions: 'Ring twice', expectedTotal: preview.total }, `k-${Math.random()}`);
  await switchTo('shop_dev');
  for (const a of ['accept', 'start_preparing', 'mark_ready']) await shop.orderAction(order.id, a);
  return order;
}

async function riderOnlineNearStore() {
  await switchTo('rider_dev');
  await rider.setOnline(true);
  await rider.sendLocation({ ...DEV_AREA, accuracy: 10 });
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('access & registration', () => {
  it('only approved delivery partners reach /delivery', async () => {
    await login('customer_dev');
    await expect(rider.getDashboard()).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    await switchTo('rider_dev');
    expect(await rider.getDashboard()).toMatchObject({ online: false, active: null, today: { deliveries: 0 } });
  });

  it('registration needs a vehicle number for motor vehicles', async () => {
    const base = { fullName: 'Ravi Rider', username: 'ravi_rides', phone: '+919876500011', password: 'Secret123' };
    await expect(rider.registerPartner({ ...base, vehicle: { type: 'scooter' } })).rejects.toMatchObject({ fieldErrors: { vehicleNumber: expect.any(String) } });
    const otp = await rider.registerPartner({ ...base, vehicle: { type: 'bicycle' } });
    expect(otp.verificationId).toBeTruthy();
  });
});

describe('online, offers and location', () => {
  it('offers need online + a recent location, show only the drop area, and location is refused offline', async () => {
    const order = await readyDeliveryOrder();
    await switchTo('rider_dev');
    expect(await rider.getOffers()).toMatchObject({ items: [], reason: 'OFFLINE' });
    await expect(rider.sendLocation(DEV_AREA)).rejects.toMatchObject({ code: 'OFFLINE' });
    await rider.setOnline(true);
    expect(await rider.getOffers()).toMatchObject({ items: [], reason: 'NO_LOCATION' });
    await rider.sendLocation({ ...DEV_AREA, accuracy: 10 });
    const { items } = await rider.getOffers();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ orderId: order.id, dropArea: 'Ameerpet, Hyderabad', earning: 25, cashToCollect: order.total });
    expect(items[0]).not.toHaveProperty('customer');
    await rider.declineOffer(order.id);
    expect((await rider.getOffers()).items).toEqual([]);
  });

  it('far-away partners get no offers', async () => {
    await readyDeliveryOrder();
    await switchTo('rider_dev');
    await rider.setOnline(true);
    await rider.sendLocation({ latitude: 12.9716, longitude: 77.5946 });
    expect((await rider.getOffers()).items).toEqual([]);
  });
});

describe('a delivery from accept to delivered', () => {
  it('accept → pickup → wrong code → right code; customer sees the partner name but never the code', async () => {
    const order = await readyDeliveryOrder();
    const capture = captureCode();
    try {
      await riderOnlineNearStore();
      const a = await rider.acceptOffer(order.id);
      expect(a).toMatchObject({ step: 'to_store', allowedActions: ['pickup', 'release'], customer: { instructions: 'Ring twice' } });
      expect(JSON.stringify(a)).not.toContain(capture.code());
      await expect(rider.setOnline(false)).rejects.toMatchObject({ code: 'HAS_ACTIVE_DELIVERY' });
      await expect(rider.deliver(order.id, '0000')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });

      const picked = await rider.confirmPickup(order.id);
      expect(picked).toMatchObject({ step: 'to_customer', status: 'out_for_delivery', allowedActions: ['deliver'] });

      await switchTo('customer_dev');
      const seen = await orders.getOrder(order.id);
      expect(seen.status).toBe('out_for_delivery');
      expect(seen.delivery).toEqual(expect.objectContaining({ partnerName: 'Dev Rider' }));
      expect(seen.delivery).not.toHaveProperty('partnerId');
      expect(JSON.stringify(seen)).not.toContain(`"${capture.code()}"`);

      await switchTo('rider_dev');
      const wrong = capture.code() === '1234' ? '4321' : '1234';
      await expect(rider.deliver(order.id, wrong)).rejects.toMatchObject({ code: 'OTP_INVALID', details: { attemptsLeft: 4 } });
      const done = await rider.deliver(order.id, capture.code());
      expect(done).toMatchObject({ step: 'delivered', status: 'delivered', allowedActions: [] });

      const h = await rider.getHistory();
      expect(h.items[0]).toMatchObject({ orderId: order.id, earning: 25, cashCollected: order.total });
      expect(h.summary.today).toMatchObject({ deliveries: 1, earnings: 25, cashCollected: order.total });

      await switchTo('customer_dev');
      expect(await orders.getOrder(order.id)).toMatchObject({ status: 'delivered', payment: { status: 'paid' } });
    } finally {
      capture.restore();
    }
  });

  it('five wrong codes lock the delivery for support', async () => {
    const order = await readyDeliveryOrder();
    const capture = captureCode();
    try {
      await riderOnlineNearStore();
      await rider.acceptOffer(order.id);
      await rider.confirmPickup(order.id);
      const wrong = capture.code() === '1111' ? '2222' : '1111';
      for (let i = 0; i < 4; i += 1) await expect(rider.deliver(order.id, wrong)).rejects.toMatchObject({ code: 'OTP_INVALID' });
      await expect(rider.deliver(order.id, wrong)).rejects.toMatchObject({ code: 'OTP_ATTEMPTS_EXCEEDED' });
      await expect(rider.deliver(order.id, capture.code())).rejects.toMatchObject({ code: 'OTP_ATTEMPTS_EXCEEDED' });
    } finally {
      capture.restore();
    }
  });

  it('releasing before pickup puts the order back for other partners', async () => {
    const order = await readyDeliveryOrder();
    await riderOnlineNearStore();
    await rider.acceptOffer(order.id);
    await expect(rider.releaseAssignment(order.id, 'x')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await rider.releaseAssignment(order.id, 'Vehicle problem');
    expect(await rider.getCurrent()).toBeNull();
    await switchTo('shop_dev');
    expect((await shop.getOrder(order.id)).status).toBe('ready');
  });
});

describe('helpers', () => {
  it('builds a directions link for the phone maps app', () => {
    expect(mapsUrl({ latitude: 17.4, longitude: 78.4 }, 'android')).toBe('https://www.google.com/maps/dir/?api=1&destination=17.4,78.4');
    expect(mapsUrl({ latitude: 17.4, longitude: 78.4 }, 'ios')).toContain('daddr=17.4,78.4');
  });

  it('vehicle number format', () => {
    const base = { fullName: 'Ravi K', username: 'ravi_k', phone: '9876543210', password: 'Secret123', confirmPassword: 'Secret123' };
    expect(partnerRegisterSchema.safeParse({ ...base, vehicleType: 'bicycle', vehicleNumber: '' }).success).toBe(true);
    expect(partnerRegisterSchema.safeParse({ ...base, vehicleType: 'motorcycle', vehicleNumber: 'TS09AB1234' }).success).toBe(true);
    expect(partnerRegisterSchema.safeParse({ ...base, vehicleType: 'motorcycle', vehicleNumber: 'ABC' }).success).toBe(false);
  });
});

describe('ActiveDeliveryScreen', () => {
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

  // React Query updates land outside act() in this environment, so let them settle inside act.
  const settle = (ms = 1500) => act(() => new Promise((r) => setTimeout(r, ms)));
  const settleUntil = async (testID, tries = 20) => {
    for (let i = 0; i < tries && !screen.queryByTestId(testID); i += 1) await settle(500);
    return screen.getByTestId(testID);
  };

  it('confirms pickup, then completes with the customer code', async () => {
    const order = await readyDeliveryOrder();
    const capture = captureCode();
    try {
      await riderOnlineNearStore();
      await rider.acceptOffer(order.id);
      const navigation = { navigate: jest.fn() };
      await render(<ActiveDeliveryScreen navigation={navigation} />, { wrapper: providers });
      const pickupButton = await settleUntil('rider-pickup');
      await act(async () => {
        fireEvent.press(pickupButton);
      });
      // The dialog's confirm button carries the same label as the screen button; it renders last.
      const labels = screen.getAllByText('Picked up – start delivery');
      await act(async () => {
        fireEvent.press(labels[labels.length - 1]);
      });
      const otpField = await settleUntil('rider-otp');
      await act(async () => {
        fireEvent.changeText(otpField, capture.code());
      });
      await act(async () => {
        fireEvent.press(screen.getByTestId('rider-deliver'));
      });
      await settle(1500);
      await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('CompletionResult', expect.objectContaining({ orderId: order.id, earning: 25 })));
    } finally {
      capture.restore();
    }
  });
});

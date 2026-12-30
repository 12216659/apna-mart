// Paying through the gateway's own page (Payment screen) and the admin's refund button. The API is
// replaced here; its rules are tested in supabase/tests/payments.test.mjs.
import { readFileSync } from 'fs';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as admin from '../services/adminService';
import * as orders from '../services/orderService';
import { LanguageProvider } from '../context/LanguageContext';
import { ToastProvider } from '../components/common';
import { STORAGE_KEYS } from '../config/constants';
import linking from '../navigation/linking';
import PaymentScreen from '../screens/customer/checkout/PaymentScreen';
import OrderConfirmationScreen from '../screens/customer/orders/OrderConfirmationScreen';
import OrderDetailsScreen from '../screens/customer/orders/OrderDetailsScreen';
import { AdminOrderDetailScreen } from '../screens/admin/AdminDetailScreens';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: false } } } }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }), useFocusEffect: () => {} }));
jest.mock('expo-linking', () => ({ createURL: () => 'apnamart://' })); // needs the app's own scheme
jest.mock('../services/orderService');
jest.mock('../services/adminService');
const mockPage = { open: jest.fn(async () => {}), cancel: jest.fn() };
jest.mock('../utils/openPaymentPage', () => ({ preparePaymentPage: () => mockPage }));
const mockRefreshCart = jest.fn(async () => {});
jest.mock('../context/CartContext', () => ({ useCart: () => ({ refresh: mockRefreshCart }) }));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'admin', fullName: 'Asha Admin' } }) }));

const URL_ = 'https://mercury.phonepe.com/page/1';
const WAITING = { orderId: 'o1', orderNumber: 'AM1', orderStatus: 'pending_payment', storeId: '2', storeName: 'Fresh Mart', method: 'upi', label: 'UPI', amount: 300, status: 'pending', secondsLeft: 500, gateway: 'phonepe', sandbox: false, checkoutUrl: null, testMode: false };
const ORDER = {
  id: 'o1', orderNumber: 'AM1', status: 'cancelled', statusHistory: [], fulfilment: 'pickup', store: { id: '2', name: 'Fresh Mart' }, items: [], priceLines: [], total: 300, placedAt: '2026-12-28T10:00:00Z',
  payment: { method: 'upi', label: 'UPI', status: 'refund_pending' }, customer: { id: 'c1', name: 'Asha', phoneMasked: '••••1234' }, canAdminCancel: false,
  refund: { status: 'requested', amount: 300, error: null, canRefund: true },
};
const navigation = { navigate: jest.fn(), reset: jest.fn(), replace: jest.fn(), canGoBack: () => true, goBack: jest.fn() };
let client;
const show = (Screen, params) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={client}>
        <LanguageProvider>
          <ToastProvider>
            <Screen navigation={navigation} route={{ params }} />
          </ToastProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => client.clear());

describe('payment screen', () => {
  it("opens the gateway's page, and only moves on when the server says it was paid", async () => {
    orders.getPayment.mockResolvedValue(WAITING);
    orders.startPayment.mockResolvedValue({ ...WAITING, checkoutUrl: URL_ });
    await show(PaymentScreen, { orderId: 'o1' });
    await fireEvent.press(await screen.findByTestId('payment-open'));
    await waitFor(() => expect(mockPage.open).toHaveBeenCalledWith(URL_));
    expect(orders.startPayment).toHaveBeenCalledWith('o1');
    expect(navigation.reset).not.toHaveBeenCalled();
    client.setQueryData(['payment', 'o1'], { ...WAITING, status: 'paid', orderStatus: 'placed' });
    await waitFor(() => expect(navigation.reset).toHaveBeenCalled());
  });

  it('closes the prepared tab when no page could be opened', async () => {
    orders.getPayment.mockResolvedValue(WAITING);
    orders.startPayment.mockRejectedValue(new Error('no answer'));
    await show(PaymentScreen, { orderId: 'o1' });
    await fireEvent.press(await screen.findByTestId('payment-open'));
    await waitFor(() => expect(mockPage.cancel).toHaveBeenCalled());
    expect(mockPage.open).not.toHaveBeenCalled();
  });

  it('a failed payment opens a new page', async () => {
    orders.getPayment.mockResolvedValue({ ...WAITING, status: 'failed' });
    orders.startPayment.mockResolvedValue({ ...WAITING, checkoutUrl: URL_ });
    await show(PaymentScreen, { orderId: 'o1' });
    await fireEvent.press(await screen.findByTestId('payment-retry'));
    await waitFor(() => expect(mockPage.open).toHaveBeenCalledWith(URL_));
  });

  it("says so when it is the gateway's test mode or no gateway is connected", async () => {
    orders.getPayment.mockResolvedValue({ ...WAITING, sandbox: true });
    const view = await show(PaymentScreen, { orderId: 'o1' });
    expect(await screen.findByText(/Test mode/)).toBeTruthy();
    await view.unmount();
    client.clear();
    orders.getPayment.mockResolvedValue({ ...WAITING, gateway: null });
    await show(PaymentScreen, { orderId: 'o1' });
    expect(await screen.findByText(/isn't connected yet/)).toBeTruthy();
    expect(screen.queryByTestId('payment-open')).toBeNull();
  });

  it('back from the gateway: confirms first, and offers to pay again when nothing was paid', async () => {
    jest.useFakeTimers();
    try {
      orders.getPayment.mockResolvedValue(WAITING);
      await show(PaymentScreen, { orderId: 'o1', returned: '1' });
      expect(screen.getByText('Confirming your payment…')).toBeTruthy();
      expect(screen.queryByTestId('payment-open')).toBeNull();
      await act(async () => jest.advanceTimersByTime(16_000));
      expect(screen.getByTestId('payment-open')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('back from the gateway: a failed payment shows at once', async () => {
    orders.getPayment.mockResolvedValue({ ...WAITING, status: 'failed' });
    await show(PaymentScreen, { orderId: 'o1', returned: '1' });
    expect(await screen.findByTestId('payment-retry')).toBeTruthy();
  });

  it('out of time: the cart loads again, because the items are back in it', async () => {
    orders.getPayment.mockResolvedValue(WAITING);
    await show(PaymentScreen, { orderId: 'o1' });
    await screen.findByTestId('payment-open');
    expect(mockRefreshCart).not.toHaveBeenCalled();
    await act(async () => client.setQueryData(['payment', 'o1'], { ...WAITING, status: 'expired', orderStatus: 'cancelled' }));
    await waitFor(() => expect(mockRefreshCart).toHaveBeenCalled());
  });

  it('the return page finds the sign-in under the key the app uses', () => {
    expect(readFileSync('public/payment-return.html', 'utf8')).toContain(`getItem('${STORAGE_KEYS.ACCESS_TOKEN}')`);
  });

  it('has an address, so the gateway can send the customer back to it', () => {
    expect(linking.config.screens.Payment).toBe('order/:orderId/payment');
  });
});

describe('payment successful', () => {
  const PAID = { ...ORDER, status: 'placed', refund: null, payment: { method: 'upi', label: 'UPI', status: 'paid' } };

  it('plays once over the order page after paying, and a tap skips it', async () => {
    orders.getOrder.mockResolvedValue(PAID);
    await show(OrderConfirmationScreen, { orderId: 'o1', justPlaced: true, paidNow: true });
    await fireEvent.press(await screen.findByRole('alert', { name: /Payment successful.*AM1/ }));
    await waitFor(() => expect(screen.queryByTestId('payment-success')).toBeNull());
    expect(screen.getByText('Order placed!')).toBeTruthy();
  });

  it.each([
    ['cash on delivery', PAID, { justPlaced: true }],
    ['an unpaid order', { ...PAID, payment: { ...PAID.payment, status: 'pending' } }, { justPlaced: true, paidNow: true }],
  ])('is not shown for %s', async (_, order, params) => {
    orders.getOrder.mockResolvedValue(order);
    await show(OrderConfirmationScreen, { orderId: 'o1', ...params });
    expect(await screen.findByText('Order placed!')).toBeTruthy();
    expect(screen.queryByTestId('payment-success')).toBeNull();
  });
});

describe('who cancelled an order', () => {
  it.each([
    ['customer', AdminOrderDetailScreen, 'Cancelled by the customer: Late'],
    ['admin', AdminOrderDetailScreen, 'Cancelled by Apna Mart: Late'],
    ['customer', OrderDetailsScreen, 'You cancelled this order: Late'],
    ['admin', OrderDetailsScreen, 'Cancelled by Apna Mart: Late'],
  ])('by the %s', async (cancelledBy, Screen, message) => {
    const order = { ...ORDER, cancelledBy, cancelReason: 'Late' };
    admin.getOrder.mockResolvedValue(order);
    orders.getOrder.mockResolvedValue(order);
    await show(Screen, { id: 'o1', orderId: 'o1' });
    expect(await screen.findByText(message)).toBeTruthy();
  });
});

describe('admin refund', () => {
  it('is sent only after a confirmation', async () => {
    admin.getOrder.mockResolvedValue(ORDER);
    admin.refundOrder.mockResolvedValue({ ...ORDER, refund: { ...ORDER.refund, status: 'processing', canRefund: false } });
    await show(AdminOrderDetailScreen, { id: 'o1' });
    await fireEvent.press(await screen.findByTestId('admin-refund'));
    expect(admin.refundOrder).not.toHaveBeenCalled();
    await fireEvent.press(await screen.findByText('Yes, refund'));
    await waitFor(() => expect(admin.refundOrder.mock.calls[0][0]).toBe('o1'));
  });

  it('shows why a refund was declined; one on its way has no button', async () => {
    admin.getOrder.mockResolvedValue({ ...ORDER, refund: { ...ORDER.refund, status: 'failed', error: 'LOW_BALANCE' } });
    const view = await show(AdminOrderDetailScreen, { id: 'o1' });
    expect(await screen.findByText(/LOW_BALANCE/)).toBeTruthy();
    expect(screen.getByTestId('admin-refund')).toBeTruthy();
    await view.unmount();
    client.clear();
    admin.getOrder.mockResolvedValue({ ...ORDER, refund: { ...ORDER.refund, status: 'processing', canRefund: false } });
    await show(AdminOrderDetailScreen, { id: 'o1' });
    expect(await screen.findByText(/on its way/)).toBeTruthy();
    expect(screen.queryByTestId('admin-refund')).toBeNull();
  });

  it('waits on the dashboard and opens its order', async () => {
    const none = { total: 0, active: 0, suspended: 0 };
    admin.getDashboard.mockResolvedValue({
      stats: { users: none, customers: 0, shopkeepers: 0, stores: none, partners: none, products: { total: 0, blocked: 0 } },
      pending: { stores: 0, partners: 0, rangeRequests: 0, refunds: 1 }, queue: [],
      refunds: [{ orderId: 'o1', orderNumber: 'AM1', storeName: 'Fresh Mart', customerName: 'Asha', amount: 300, requestedAt: '2026-12-28T10:00:00Z', failed: false }],
    });
    await show(AdminDashboardScreen);
    await fireEvent.press(await screen.findByTestId('refund-o1'));
    expect(navigation.navigate).toHaveBeenCalledWith('AdminOrderDetail', { id: 'o1' });
  });
});

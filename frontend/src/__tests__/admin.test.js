// F10: admin API rules (dev mock, draft contract), settings parsing, and the dashboard screen.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as admin from '../services/adminService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as shop from '../services/shopService';
import * as rider from '../services/deliveryService';
import * as stores from '../services/storeService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { orderPickup } from '../testing/shopping';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../components/common';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import { parseSettingsForm } from '../screens/admin/AdminMoneyScreens';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.setTimeout(60000);

const login = (identifier) => auth.login({ identifier, password: DEV_PASSWORD });
const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await login(identifier);
};

async function placePickupOrder(storeId = 'st_dev2') {
  await switchTo('customer_dev');
  const items = (await stores.getStoreProducts(storeId, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  for (const p of items) {
    const c = await cart.addItem({ storeId, productId: p.productId, quantity: 2, fulfilment: 'pickup' }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
  return orderPickup(storeId);
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('access', () => {
  it('only admins reach /admin', async () => {
    await login('shop_dev');
    await expect(admin.getDashboard()).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    await switchTo('admin_dev');
    const d = await admin.getDashboard();
    expect(d.pending).toEqual({ stores: 1, partners: 1, rangeRequests: 0 }); // seeded shop_pending + rider_pending
    expect(d.stats).toMatchObject({ users: { suspended: 0 }, stores: { total: 4, active: 4, suspended: 0 }, partners: { total: 1, active: 1 }, products: { blocked: 0 }, banners: { total: 2, active: 2 } });
    expect(d).not.toHaveProperty('pipeline'); // live orders are not part of the admin panel
  });
});

describe('applications', () => {
  it('approving a store creates it in the catalogue and lets the owner in', async () => {
    await login('admin_dev');
    const [app] = (await admin.getApplications({ type: 'store', status: 'pending' })).items;
    expect(app).toMatchObject({ type: 'store', applicant: { username: 'shop_pending' }, store: { name: 'Corner Kirana (dev sample)' } });
    // Store approval needs an admin-allocated username (an older F7 applicant may keep theirs).
    await expect(admin.approveApplication(app.id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR', fieldErrors: { username: expect.any(String) } });
    const decided = await admin.approveApplication(app.id, { username: 'shop_pending' });
    expect(decided.application.status).toBe('approved');
    expect(decided.credentials).toMatchObject({ username: 'shop_pending', temporaryPassword: expect.any(String) });
    await expect(admin.approveApplication(app.id, { username: 'shop_pending' })).rejects.toMatchObject({ code: 'ALREADY_DECIDED' });

    await switchTo('customer_dev');
    const nearby = (await stores.getNearbyStores(DEV_AREA, {}, { pageSize: 50 })).items;
    expect(nearby.map((s) => s.name)).toContain('Corner Kirana (dev sample)');
    expect(nearby.find((s) => s.name === 'Corner Kirana (dev sample)').isOpen).toBe(false); // shop opens it

    await auth.logout();
    await expect(login('shop_pending')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' }); // old password no longer works
    const me = await auth.login({ identifier: 'shop_pending', password: decided.credentials.temporaryPassword });
    expect(me.user.mustChangePassword).toBe(true);
    await auth.changePassword({ currentPassword: decided.credentials.temporaryPassword, newPassword: 'MyShop2026' });
    expect((await shop.getDashboard()).store).toMatchObject({ name: 'Corner Kirana (dev sample)', isOpen: false });
  });

  it('rejecting a partner needs a reason and shows it to them', async () => {
    await login('admin_dev');
    const [app] = (await admin.getApplications({ type: 'partner', status: 'pending' })).items;
    await expect(admin.rejectApplication(app.id, 'no')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await admin.rejectApplication(app.id, 'Vehicle details not valid');
    await switchTo('rider_pending');
    const me = await auth.login({ identifier: 'rider_pending', password: DEV_PASSWORD });
    expect(me.user).toMatchObject({ approvalStatus: 'rejected', approvalNote: 'Vehicle details not valid' });
  });
});

describe('stores and people', () => {
  it('a deactivated store disappears for customers until reactivated', async () => {
    await login('admin_dev');
    await expect(admin.setStoreActive('st_dev2', false)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await admin.setStoreActive('st_dev2', false, 'Repeated customer complaints');
    await switchTo('customer_dev');
    await expect(stores.getStore('st_dev2', DEV_AREA)).rejects.toMatchObject({ code: 'STORE_NOT_FOUND' });
    expect((await stores.getNearbyStores(DEV_AREA)).items.map((s) => s.id)).not.toContain('st_dev2');
    await switchTo('admin_dev');
    await admin.setStoreActive('st_dev2', true);
    await switchTo('customer_dev');
    expect((await stores.getStore('st_dev2', DEV_AREA)).id).toBe('st_dev2');
  });

  it('suspending signs the person out everywhere and blocks login', async () => {
    await login('customer_dev');
    await switchTo('admin_dev');
    const customer = (await admin.getCustomers({ q: 'customer_dev' })).items[0];
    await admin.setSuspended(customer.id, true, 'Suspected fraud');
    await auth.logout();
    await expect(login('customer_dev')).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
    await login('admin_dev');
    await admin.setSuspended(customer.id, false);
    await switchTo('customer_dev');
    expect(await cart.getCart()).toMatchObject({ shops: [], itemCount: 0 });
  });
});

describe('orders, settings and reports', () => {
  it('admin can cancel an open order (stock restored) but not a completed one', async () => {
    const placed = await placePickupOrder();
    await switchTo('admin_dev');
    const detail = await admin.getOrder(placed.id);
    expect(detail).toMatchObject({ canAdminCancel: true, customer: { name: 'Dev Customer' } });
    const cancelled = await admin.cancelOrder(placed.id, 'Store can’t be reached');
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelledBy: 'admin', canAdminCancel: false });

    const second = await placePickupOrder();
    const { code } = await orders.getPickupOtp(second.id);
    await switchTo('shop_dev');
    for (const a of ['accept', 'start_preparing', 'mark_ready']) await shop.orderAction(second.id, a);
    await shop.verifyPickupOtp(second.id, code);
    await shop.orderAction(second.id, 'mark_collected');
    await switchTo('admin_dev');
    await expect(admin.cancelOrder(second.id, 'Customer asked to cancel')).rejects.toMatchObject({ code: 'CANNOT_CANCEL' });

    const report = await admin.getReports({});
    expect(report).toMatchObject({ completed: 1, cancelled: 1, gmv: second.total, commission: Math.round(second.total * 0.05) });
    expect(report.byStore[0]).toMatchObject({ storeId: 'st_dev2', orders: 1 });
  });

  it('settings drive shop commission, partner pay and Cash on Delivery', async () => {
    await login('admin_dev');
    await expect(admin.updateSettings({ commissionRate: 0.5 })).rejects.toMatchObject({ fieldErrors: { commissionRate: expect.any(String) } });
    await admin.updateSettings({ commissionRate: 0.1, partnerPay: 30 });
    await switchTo('shop_dev');
    expect((await shop.getEarnings({})).commissionRate).toBe(0.1);
    await switchTo('rider_dev');
    expect((await rider.getMe()).payPerDelivery).toBe(30);

    await switchTo('admin_dev');
    await admin.updateSettings({ codEnabled: false });
    const items = (await (async () => {
      await switchTo('customer_dev');
      return stores.getStoreProducts('st_dev2', DEV_AREA, { inStock: true }, { pageSize: 50 });
    })()).items.filter((p) => p.availableQuantity >= 5);
    for (const p of items.slice(0, 4)) await cart.addItem({ storeId: 'st_dev2', productId: p.productId, quantity: 2, fulfilment: 'delivery' }, DEV_AREA);
    const preview = await orders.getCheckoutPreview({ storeId: 'st_dev2', fulfilment: 'delivery' });
    expect(preview.paymentMethods.find((m) => m.id === 'cod')).toMatchObject({ available: false });
    expect(preview.paymentMethods.find((m) => m.id === 'upi')).toMatchObject({ available: true });
    await expect(orders.placeOrder({ storeId: 'st_dev2', fulfilment: 'delivery', paymentMethod: 'cod', expectedTotal: preview.total }, 'k-cod-off')).rejects.toMatchObject({ fieldErrors: { paymentMethod: expect.any(String) } });
  });
});

describe('helpers', () => {
  it('parses the settings form like the backend validates it', () => {
    expect(parseSettingsForm({ commissionPercent: '7.5', partnerPay: '30' })).toEqual({ errors: {}, values: { commissionRate: 0.075, partnerPay: 30 } });
    expect(Object.keys(parseSettingsForm({ commissionPercent: '45', partnerPay: '12.5' }).errors).sort()).toEqual(['commissionPercent', 'partnerPay']);
  });
});

describe('AdminDashboardScreen', () => {
  const providers = ({ children }) => (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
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

  it('shows the approvals queue: partners approve from the row, stores open the application', async () => {
    await login('admin_dev');
    const navigate = jest.fn();
    await render(<AdminDashboardScreen navigation={{ navigate }} />, { wrapper: providers });
    expect(await settleUntil(() => screen.queryByText('Corner Kirana (dev sample)'))).toBeTruthy();
    expect(screen.getByText('Pending Rider')).toBeTruthy();
    expect(screen.queryByText('Orders right now')).toBeNull();
    fireEvent.press(screen.getByTestId('stat-stores'));
    expect(navigate).toHaveBeenCalledWith('AdminStores', { tab: 'stores' });
    expect(screen.queryByTestId('approve-app_seed_store')).toBeNull(); // a store needs a username → detail page
    fireEvent.press(screen.getByTestId('view-app_seed_store'));
    expect(navigate).toHaveBeenCalledWith('AdminApplicationDetail', { id: 'app_seed_store' });
    await act(async () => {
      fireEvent.press(screen.getByTestId('approve-app_seed_partner'));
    });
    await settle(1500);
    await waitFor(async () => expect((await admin.getApplications({ type: 'partner', status: 'pending' })).items).toHaveLength(0));
  });
});

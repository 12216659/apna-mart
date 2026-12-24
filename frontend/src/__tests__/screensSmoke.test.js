// F12 QA: render every screen as the right signed-in role on the dev mock, in all three languages
// where it matters, and fail if a screen crashes, logs a React error, or shows a raw
// translation key (e.g. "notifSettings.title") instead of real text.
import { render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '../i18n';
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
import * as storage from '../services/storageService';
import { orderPickup } from '../testing/shopping';
import { STORAGE_KEYS } from '../config/constants';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LocationProvider, useLocation } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { NotificationProvider } from '../context/NotificationContext';
import { ToastProvider } from '../components/common';

import AdminCatalogueScreen from '../screens/admin/AdminCatalogueScreen';
import AdminProductScreen from '../screens/admin/AdminProductScreen';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import { AdminOrderDetailScreen, AdminStoreDetailScreen, AdminUserDetailScreen } from '../screens/admin/AdminDetailScreens';
import { AdminCustomersScreen, AdminPartnersScreen, AdminStoresScreen } from '../screens/admin/AdminListsScreens';
import { AdminReportsScreen, AdminSettingsScreen } from '../screens/admin/AdminMoneyScreens';
import DeliveryRegisterScreen from '../screens/auth/DeliveryRegisterScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import LandingScreen from '../screens/auth/LandingScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import OtpScreen from '../screens/auth/OtpScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';
import ShopManagerOptionsScreen from '../screens/auth/ShopManagerOptionsScreen';
import ShopkeeperRegisterScreen from '../screens/auth/ShopkeeperRegisterScreen';
import SignupScreen from '../screens/auth/SignupScreen';
import OnboardingScreen from '../screens/onboarding/OnboardingScreen';
import AddressFormScreen from '../screens/customer/addresses/AddressFormScreen';
import AddressListScreen from '../screens/customer/addresses/AddressListScreen';
import CartScreen from '../screens/customer/cart/CartScreen';
import CategoriesScreen from '../screens/customer/categories/CategoriesScreen';
import ShopCartScreen from '../screens/customer/cart/ShopCartScreen';
import CheckoutScreen from '../screens/customer/checkout/CheckoutScreen';
import PaymentScreen from '../screens/customer/checkout/PaymentScreen';
import FavouritesScreen from '../screens/customer/favourites/FavouritesScreen';
import HomeScreen from '../screens/customer/home/HomeScreen';
import DeliveryOtpScreen from '../screens/customer/orders/DeliveryOtpScreen';
import DeliverySuccessScreen from '../screens/customer/orders/DeliverySuccessScreen';
import MyOrdersScreen from '../screens/customer/orders/MyOrdersScreen';
import OrderConfirmationScreen from '../screens/customer/orders/OrderConfirmationScreen';
import OrderDetailsScreen from '../screens/customer/orders/OrderDetailsScreen';
import ProductDetailsScreen from '../screens/customer/product/ProductDetailsScreen';
import { AccountPasswordScreen, ChangePhoneScreen, DeleteAccountScreen } from '../screens/customer/profile/AccountSecurityScreens';
import EditProfileScreen from '../screens/customer/profile/EditProfileScreen';
import ProfileScreen from '../screens/customer/profile/ProfileScreen';
import SearchScreen from '../screens/customer/search/SearchScreen';
import NearbyStoresScreen from '../screens/customer/stores/NearbyStoresScreen';
import OrderTrackingScreen from '../screens/customer/orders/OrderTrackingScreen';
import LocationPickerScreen from '../screens/location/LocationPickerScreen';
import StoreDetailsScreen from '../screens/customer/stores/StoreDetailsScreen';
import ActiveDeliveryScreen from '../screens/delivery/ActiveDeliveryScreen';
import CompletionResultScreen from '../screens/delivery/CompletionResultScreen';
import DeliveryDashboardScreen from '../screens/delivery/DeliveryDashboardScreen';
import DeliveryHistoryScreen from '../screens/delivery/DeliveryHistoryScreen';
import DeliveryProfileScreen from '../screens/delivery/DeliveryProfileScreen';
import HelpScreen from '../screens/shared/HelpScreen';
import LegalScreen from '../screens/shared/LegalScreen';
import NotificationSettingsScreen from '../screens/shared/NotificationSettingsScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';
import EarningsScreen from '../screens/shopkeeper/EarningsScreen';
import ProductFormScreen from '../screens/shopkeeper/ProductFormScreen';
import ShopDashboardScreen from '../screens/shopkeeper/ShopDashboardScreen';
import ShopMoreScreen from '../screens/shopkeeper/ShopMoreScreen';
import ShopOrderDetailsScreen from '../screens/shopkeeper/ShopOrderDetailsScreen';
import ShopOrdersScreen from '../screens/shopkeeper/ShopOrdersScreen';
import ShopProductsScreen from '../screens/shopkeeper/ShopProductsScreen';
import StoreSettingsScreen from '../screens/shopkeeper/StoreSettingsScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0', extra: { appEnv: 'development', enableDevMocks: true } } },
}));
const mockNav = () => ({
  navigate: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
  goBack: jest.fn(),
  popToTop: jest.fn(),
  canGoBack: () => true,
  setOptions: jest.fn(),
  setParams: jest.fn(),
  addListener: () => () => {},
  getParent: () => undefined,
  isFocused: () => true,
});
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => mockNav(),
    useRoute: () => ({ params: {} }),
    useIsFocused: () => true,
    useFocusEffect: (cb) => React.useEffect(cb, [cb]),
  };
});
jest.mock('../components/map/AppMap', () => () => null);
jest.setTimeout(120000);

const STORE = 'st_dev2';
const NEAR_STORE = { latitude: 17.4365, longitude: 78.4498 };
const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier, password: DEV_PASSWORD });
};

/** A delivery order taken all the way to "out for delivery"; returns ids every role needs. */
async function seedOrder() {
  await switchTo('customer_dev');
  const addr = await addresses.createAddress({ type: 'home', house: 'Flat 2', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', ...NEAR_STORE });
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  for (const p of items) {
    const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'delivery' }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
  const preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id });
  const order = await orders.placeOrder({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'cod', expectedTotal: preview.total }, `k-${Math.random()}`);
  // Also: a paid pickup order, an order still waiting for its payment, and a cart at another shop.
  const fill = async (fulfilment) => {
    for (const p of items) {
      const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment }, DEV_AREA);
      if (c.subtotal >= 250) break;
    }
  };
  await fill('pickup');
  const pickup = await orderPickup(STORE);
  await fill('delivery');
  const again = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id });
  const unpaid = await orders.placeOrder({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'card', expectedTotal: again.total }, 'k-unpaid');
  const cartStoreId = 'st_dev1';
  await cart.addItem({ storeId: cartStoreId, productId: (await stores.getStoreProducts(cartStoreId, DEV_AREA, { inStock: true })).items[0].productId }, DEV_AREA);
  await switchTo('shop_dev');
  for (const a of ['accept', 'start_preparing', 'mark_ready']) await shop.orderAction(order.id, a);
  const product = (await shop.getProducts({ pageSize: 5 })).items[0];
  const log = jest.spyOn(console, 'log').mockImplementation(() => {}); // delivery code is logged
  await switchTo('rider_dev');
  await rider.setOnline(true);
  await rider.sendLocation({ ...DEV_AREA, accuracy: 10 });
  await rider.acceptOffer(order.id);
  await rider.confirmPickup(order.id);
  log.mockRestore();
  return { orderId: order.id, addressId: addr.id, productId: product.productId, shopProductId: product.id, customerId: order.userId, pickupOrderId: pickup.id, unpaidOrderId: unpaid.id, cartStoreId };
}

const RAW_KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+)+$/;
function allText(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node.trim());
  else if (Array.isArray(node)) node.forEach((n) => allText(n, out));
  else if (node.children) allText(node.children, out);
  return out;
}

// RootNavigator/CustomerNavigator never mount a screen until auth has finished its restore and
// (for customer screens) a location is resolved — real screens are never rendered with those
// still in flight. Rendering a screen directly here skips that wait, so mirror it: hold off until
// both have settled, same as the app does before it would ever reach this screen.
function AppGate({ children }) {
  const { status } = useAuth();
  const { ready } = useLocation();
  if (status === 'booting' || !ready) return null;
  return children;
}

function providers({ children }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  return (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={qc}>
        <LanguageProvider>
          <AuthProvider>
            <LocationProvider>
              <CartProvider>
                <NotificationProvider>
                  <ToastProvider>
                    <AppGate>{children}</AppGate>
                  </ToastProvider>
                </NotificationProvider>
              </CartProvider>
            </LocationProvider>
          </AuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/** Render, let queries settle, then check text + console. Returns the visible strings. */
async function smoke(Screen, params = {}) {
  const errors = [];
  const spy = jest.spyOn(console, 'error').mockImplementation((...a) => {
    const msg = a.map(String).join(' ');
    if (!/not wrapped in act|act\(\.\.\.\)/.test(msg)) errors.push(msg);
  });
  let view;
  try {
    view = await render(<Screen navigation={mockNav()} route={{ params }} />, { wrapper: providers });
    // Screens settle at very different speeds (one query vs. several sequential ones, plus the
    // auth/location gate above) — poll for content instead of a fixed sleep, so fast screens don't
    // pay for slow ones and slow ones still get a real chance before failing.
    await waitFor(
      () => {
        expect(allText(view.toJSON()).filter(Boolean).length).toBeGreaterThan(0);
      },
      { timeout: 5000, interval: 100 }
    );
    const text = allText(view.toJSON()).filter(Boolean);
    const raw = text.filter((s) => RAW_KEY.test(s));
    expect({ raw, errors }).toEqual({ raw: [], errors: [] });
    expect(text.length).toBeGreaterThan(0);
    return text;
  } finally {
    // Always unmount, even on failure — a screen left mounted keeps its timers (polling,
    // debounce, toast auto-dismiss) running for real, which corrupts whichever test runs next.
    view?.unmount();
    spy.mockRestore();
  }
}

let ids;
beforeAll(async () => {
  await resetMockDb();
  // In the real app, CustomerNavigator only ever mounts Home etc once a location is selected
  // (otherwise it shows LocationSetup instead) — seed one so screens rendered directly here see
  // the same state they'd see in the app, instead of a location-less state the app never reaches.
  await storage.setJSON(STORAGE_KEYS.SELECTED_LOCATION, { ...DEV_AREA, addressId: null });
  ids = await seedOrder();
});
afterEach(() => i18n.changeLanguage('en'));

const signedOut = [
  ['Landing', LandingScreen],
  ['Onboarding', OnboardingScreen],
  ['Login', LoginScreen],
  ['Signup', SignupScreen],
  ['Otp', OtpScreen, { phone: '9876543210', purpose: 'signup' }],
  ['Forgot password', ForgotPasswordScreen],
  ['Reset password', ResetPasswordScreen, { phone: '9876543210', resetToken: 'x' }],
  ['Shop manager options', ShopManagerOptionsScreen],
  ['Shopkeeper register', ShopkeeperRegisterScreen],
  ['Delivery register', DeliveryRegisterScreen],
];
const byRole = {
  customer_dev: [
    ['Home', HomeScreen],
    ['Nearby stores', NearbyStoresScreen],
    ['Store details', StoreDetailsScreen, () => ({ storeId: STORE })],
    ['Product details', ProductDetailsScreen, () => ({ storeId: STORE, productId: ids.productId })],
    ['Categories', CategoriesScreen],
    ['Search', SearchScreen],
    ['Favourites', FavouritesScreen],
    ['Cart', CartScreen],
    ['Shop cart', ShopCartScreen, () => ({ storeId: ids.cartStoreId })],
    ['Checkout', CheckoutScreen, () => ({ storeId: ids.cartStoreId })],
    ['Payment', PaymentScreen, () => ({ orderId: ids.unpaidOrderId })],
    ['Confirm location', LocationPickerScreen, () => ({ mode: 'confirm' })],
    ['Order tracking', OrderTrackingScreen, () => ({ orderId: ids.orderId })],
    ['Pickup tracking', OrderTrackingScreen, () => ({ orderId: ids.pickupOrderId })],
    ['Pickup order details', OrderDetailsScreen, () => ({ orderId: ids.pickupOrderId })],
    ['Help about an order', HelpScreen, () => ({ orderNumber: 'AM1', storeName: 'Fresh Mart' })],
    ['My orders', MyOrdersScreen],
    ['Order confirmation', OrderConfirmationScreen, () => ({ orderId: ids.orderId })],
    ['Order details', OrderDetailsScreen, () => ({ orderId: ids.orderId })],
    ['Delivery code', DeliveryOtpScreen, () => ({ orderId: ids.orderId })],
    ['Delivery success', DeliverySuccessScreen, () => ({ orderId: ids.orderId })],
    ['Addresses', AddressListScreen],
    ['Address form', AddressFormScreen, () => ({ id: ids.addressId })],
    ['Profile', ProfileScreen],
    ['Edit profile', EditProfileScreen],
    ['Change phone', ChangePhoneScreen],
    ['Account password', AccountPasswordScreen],
    ['Delete account', DeleteAccountScreen],
    ['Notifications', NotificationsScreen],
    ['Notification settings', NotificationSettingsScreen],
    ['Help', HelpScreen],
    ['Privacy', LegalScreen, () => ({ doc: 'privacy' })],
    ['Terms', LegalScreen, () => ({ doc: 'terms' })],
  ],
  shop_dev: [
    ['Shop dashboard', ShopDashboardScreen],
    ['Shop orders', ShopOrdersScreen],
    ['Shop order details', ShopOrderDetailsScreen, () => ({ orderId: ids.orderId })],
    ['Shop products', ShopProductsScreen],
    ['Product form (edit)', ProductFormScreen, () => ({ id: ids.shopProductId })],
    ['Product form (new)', ProductFormScreen],
    ['Earnings', EarningsScreen],
    ['Store settings', StoreSettingsScreen],
    ['Shop more', ShopMoreScreen],
    ['Shop notifications', NotificationsScreen],
    ['Shop help', HelpScreen],
  ],
  rider_dev: [
    ['Rider dashboard', DeliveryDashboardScreen],
    ['Active delivery', ActiveDeliveryScreen],
    ['Rider history', DeliveryHistoryScreen],
    ['Rider profile', DeliveryProfileScreen],
    ['Completion result', CompletionResultScreen, () => ({ orderId: ids.orderId, result: 'delivered' })],
    ['Rider notification settings', NotificationSettingsScreen],
  ],
  admin_dev: [
    ['Admin dashboard', AdminDashboardScreen],
    ['Admin stores', AdminStoresScreen],
    ['Admin store detail', AdminStoreDetailScreen, () => ({ id: STORE })],
    ['Admin partners', AdminPartnersScreen],
    ['Admin customers', AdminCustomersScreen],
    ['Admin customer detail', AdminUserDetailScreen, () => ({ id: ids.customerId })],
    ['Admin order detail', AdminOrderDetailScreen, () => ({ orderId: ids.orderId, id: ids.orderId })],
    ['Admin products', AdminCatalogueScreen],
    ['Admin store products', AdminCatalogueScreen, () => ({ tab: 'products', storeId: STORE, storeName: 'Store' })],
    ['Admin categories', AdminCatalogueScreen, () => ({ tab: 'categories' })],
    ['Admin product', AdminProductScreen, () => ({ id: 'p_milk' })],
    ['Admin shopkeeper list', AdminStoresScreen, () => ({ tab: 'active' })],
    ['Admin store list', AdminStoresScreen, () => ({ tab: 'stores' })],
    ['Admin reports', AdminReportsScreen],
    ['Admin settings', AdminSettingsScreen],
  ],
};

// it.each decides whether a test wants a Jest `done` callback by comparing the test function's
// declared arity to each row's length — a mix of 2- and 3-element rows under a 3-arg test
// function trips that into thinking a 2-element row means "take a callback", which then
// collides with the function being async. Pad every row to exactly 3 elements to avoid it.
const rows = (list) => list.map(([n, Screen, params]) => [n, Screen, params]);

describe('signed out', () => {
  beforeAll(() => auth.logout().catch(() => {}));
  it.each(rows(signedOut))('%s renders', async (_n, Screen, params) => {
    await smoke(Screen, params);
  });
});

describe.each(Object.keys(byRole))('as %s', (who) => {
  beforeAll(() => switchTo(who));
  it.each(rows(byRole[who]))('%s renders', async (_n, Screen, params) => {
    await smoke(Screen, typeof params === 'function' ? params() : params);
  });
});

// Every customer screen, again in Telugu and Hindi: catches keys missing from te/hi only.
describe.each(['te', 'hi'])('customer screens in %s', (lang) => {
  beforeAll(() => switchTo('customer_dev'));
  it.each(rows(byRole.customer_dev.filter(([n]) => ['Home', 'Profile', 'Edit profile', 'Change phone', 'Account password', 'Delete account', 'Notification settings', 'Help', 'Privacy', 'Order details', 'Cart', 'Shop cart', 'Checkout', 'Payment', 'Pickup tracking', 'Confirm location', 'My orders'].includes(n))))(
    '%s renders',
    async (_n, Screen, params) => {
      await i18n.changeLanguage(lang);
      await smoke(Screen, typeof params === 'function' ? params() : params);
    }
  );
});

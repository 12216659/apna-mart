// Admin panel ↔ app sync: what an admin changes is what customers, shops and delivery partners get.
// Runs against the mock (npm test) and against the real backend (npm run test:backend).
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as admin from '../services/adminService';
import * as addresses from '../services/addressService';
import * as cart from '../services/cartService';
import * as catalog from '../services/catalogService';
import * as orders from '../services/orderService';
import * as rider from '../services/deliveryService';
import * as shop from '../services/shopService';
import * as stores from '../services/storeService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA, SEED_STORES } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { ToastProvider } from '../components/common';
import AdminBannersScreen, { dayToIso } from '../screens/admin/AdminBannersScreen';
import AdminCatalogueScreen from '../screens/admin/AdminCatalogueScreen';
import AdminProductScreen from '../screens/admin/AdminProductScreen';
import { AdminUserDetailScreen } from '../screens/admin/AdminDetailScreens';
import { AdminStoresScreen } from '../screens/admin/AdminListsScreens';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } } }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }) }));
jest.setTimeout(90000);

const STORE = 'st_dev2'; // shop_dev's store
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const as = async (who) => {
  await auth.logout().catch(() => {});
  return auth.login({ identifier: who, password: DEV_PASSWORD });
};
const home = () => catalog.getHome(DEV_AREA);
const { getShopkeepers: shopkeepers, getPartners: partners, getCustomers: customers } = admin;
const person = async (list, q) => (await list({ q })).items[0];

async function deliveryOrder() {
  await as('customer_dev');
  const near = SEED_STORES.find((s) => s.id === STORE);
  const addr = await addresses.createAddress({ type: 'home', house: 'Flat 2', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', latitude: near.latitude, longitude: near.longitude });
  for (const p of (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((x) => x.availableQuantity >= 5)) {
    if ((await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'delivery' }, DEV_AREA)).subtotal >= 250) break;
  }
  const preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id });
  return orders.placeOrder({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'cod', expectedTotal: preview.total }, `k-${Math.random()}`);
}
async function acceptedByRider() {
  const order = await deliveryOrder();
  await as('shop_dev');
  for (const a of ['accept', 'start_preparing', 'mark_ready']) await shop.orderAction(order.id, a);
  await as('rider_dev');
  await rider.setOnline(true);
  const near = SEED_STORES.find((s) => s.id === STORE);
  await rider.sendLocation({ latitude: near.latitude, longitude: near.longitude });
  await rider.acceptOffer(order.id);
  return order;
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('banners', () => {
  it('add, edit, reorder, switch off, schedule and delete all reach the customer home page', async () => {
    await as('admin_dev');
    const { imageUrl } = await admin.uploadImage({ base64: PNG, contentType: 'image/png', folder: 'banners' });
    const b = await admin.saveBanner({ title: 'Diwali offers', description: 'Sweets and snacks', promoLabel: '20% OFF', tone: 'orange', imageUrl, target: { type: 'store', id: STORE }, isActive: true });
    expect(b).toMatchObject({ state: 'live', target: { type: 'store', id: STORE, name: expect.any(String) } });
    expect((await home()).banners.at(-1)).toMatchObject({ title: 'Diwali offers', subtitle: 'Sweets and snacks', promoLabel: '20% OFF', imageUrl, target: { type: 'store', id: STORE } });

    await admin.moveBanner(b.id, 'up');
    await admin.moveBanner(b.id, 'up');
    await admin.saveBanner({ id: b.id, title: 'Festive offers' });
    expect((await home()).banners[0].title).toBe('Festive offers');

    await admin.saveBanner({ id: b.id, isActive: false });
    expect((await home()).banners.map((x) => x.id)).not.toContain(b.id);
    expect(await admin.saveBanner({ id: b.id, isActive: true, startsAt: new Date(Date.now() + 86400000).toISOString() })).toMatchObject({ state: 'scheduled' });
    expect((await home()).banners.map((x) => x.id)).not.toContain(b.id);

    await admin.deleteBanner(b.id);
    expect(await admin.getBanners()).toHaveLength(2);
    await expect(admin.deleteBanner(b.id)).rejects.toMatchObject({ status: 404 });
  });

  it('validates input and refuses everyone but admins', async () => {
    await as('admin_dev');
    await expect(admin.saveBanner({ title: 'x' })).rejects.toMatchObject({ fieldErrors: { title: expect.any(String) } });
    await expect(admin.saveBanner({ title: 'Bad link', target: { type: 'category', id: 'nope' } })).rejects.toMatchObject({ fieldErrors: { target: expect.any(String) } });
    await expect(admin.uploadImage({ base64: 'aGk=', contentType: 'text/html', folder: 'banners' })).rejects.toMatchObject({ fieldErrors: { image: expect.any(String) } });
    for (const who of ['customer_dev', 'shop_dev', 'rider_dev']) {
      await as(who);
      for (const call of [() => admin.getBanners(), () => admin.saveBanner({ title: 'Hacked' }), () => admin.getProducts(), () => admin.removeProduct('p_milk', 'because'), () => admin.getShopkeepers(), () => admin.setSuspended('x', true, 'because')])
        await expect(call()).rejects.toMatchObject({ status: 403 });
    }
    await auth.logout();
    await expect(admin.getBanners()).rejects.toMatchObject({ status: 401 });
  });
});

describe('products', () => {
  it('filters by category, store and state; edits, hiding and removal reach the store', async () => {
    await as('admin_dev');
    const page = await admin.getProducts({ categoryId: 'cat_dairy', storeId: STORE, pageSize: 50 });
    expect(page.items.length).toBeGreaterThan(0);
    page.items.forEach((p) => expect(p).toMatchObject({ categoryId: 'cat_dairy', storesCount: 1 }));

    expect(await admin.updateProduct('p_curd', { name: 'Fresh Curd' })).toMatchObject({ name: 'Fresh Curd', stores: expect.any(Array) });
    expect((await stores.getStoreProduct(STORE, 'p_curd', DEV_AREA)).name).toBe('Fresh Curd');
    await expect(admin.updateProduct('p_curd', { name: '' })).rejects.toMatchObject({ fieldErrors: { name: expect.any(String) } });

    await admin.setProductBlocked('p_curd', true, 'Misleading details');
    await expect(stores.getStoreProduct(STORE, 'p_curd', DEV_AREA)).rejects.toMatchObject({ status: 404 });
    expect((await admin.getProducts({ status: 'blocked' })).items).toEqual([expect.objectContaining({ productId: 'p_curd', blockReason: 'Misleading details' })]);
    await admin.setProductBlocked('p_curd', false);
    expect((await stores.getStoreProduct(STORE, 'p_curd', DEV_AREA)).name).toBe('Fresh Curd');

    await expect(admin.removeProduct('p_curd', '')).rejects.toMatchObject({ fieldErrors: { reason: expect.any(String) } });
    await admin.removeProduct('p_curd', 'Duplicate product');
    await expect(admin.getProduct('p_curd')).rejects.toMatchObject({ status: 404 });
    await expect(stores.getStoreProduct(STORE, 'p_curd', DEV_AREA)).rejects.toMatchObject({ status: 404 });
  });
});

describe('suspension', () => {
  it('a suspended shopkeeper’s store and products disappear and unaccepted orders are cancelled; reinstating brings them back', async () => {
    const order = await deliveryOrder();
    await as('admin_dev');
    const keeper = await person(shopkeepers, 'shop_dev');
    expect(keeper).toMatchObject({ status: 'active', store: { id: STORE, isLive: true } });
    const detail = await admin.setSuspended(keeper.id, true, 'Repeated complaints');
    expect(detail).toMatchObject({ status: 'suspended', store: { isLive: false }, history: [expect.objectContaining({ from: 'active', to: 'suspended', reason: 'Repeated complaints' })] });
    await expect(auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD })).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });

    await as('customer_dev');
    await expect(stores.getStore(STORE, DEV_AREA)).rejects.toMatchObject({ code: 'STORE_NOT_FOUND' });
    expect((await stores.getNearbyStores(DEV_AREA, {}, { pageSize: 50 })).items.map((s) => s.id)).not.toContain(STORE);
    expect(await orders.getOrder(order.id)).toMatchObject({ status: 'cancelled' }); // kept, not deleted

    await as('admin_dev');
    expect((await admin.getDashboard()).stats.stores).toMatchObject({ active: 3, suspended: 1 });
    expect(await admin.setSuspended(keeper.id, false)).toMatchObject({ status: 'active', store: { isLive: true } });
    await as('customer_dev');
    expect((await stores.getStore(STORE, DEV_AREA)).id).toBe(STORE);
  });

  it('a suspended partner loses an order not yet collected, which goes back to the shop’s queue', async () => {
    const order = await acceptedByRider();
    await as('admin_dev');
    const partner = await person(partners, 'rider_dev');
    expect(partner.deliveryState).toBe('delivering');
    expect(await admin.setSuspended(partner.id, true, 'Documents expired')).toMatchObject({ deliveryState: 'not_eligible' });
    await expect(auth.login({ identifier: 'rider_dev', password: DEV_PASSWORD })).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
    await as('customer_dev');
    expect(await orders.getOrder(order.id)).toMatchObject({ status: 'ready' });
  });

  it('customer profile has contact, dates, activity and a paged order history', async () => {
    const order = await deliveryOrder();
    await as('admin_dev');
    const c = await person(customers, 'customer_dev');
    expect(await admin.getUser(c.id)).toMatchObject({ phone: expect.stringMatching(/^\+?\d{10,}/), createdAt: expect.any(String), activity: { lastOrderAt: expect.any(String), savedAddresses: 1 } });
    expect(await admin.getUserOrders({ userId: c.id, pageSize: 10 })).toMatchObject({ total: 1, hasMore: false, items: [expect.objectContaining({ id: order.id })] });
    await expect(admin.setSuspended(c.id, true, '')).rejects.toMatchObject({ fieldErrors: { reason: expect.any(String) } });
  });
});

describe('screens', () => {
  const settle = (ms = 400) => act(() => new Promise((r) => setTimeout(r, ms)));
  const until = async (find) => {
    for (let i = 0; i < 30 && !find(); i += 1) await settle();
    return find();
  };
  const press = async (id) => {
    expect(await until(() => screen.queryByTestId(id))).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId(id));
    });
  };
  const show = async (Screen, params, width = 390) => {
    const navigation = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true };
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <LanguageProvider>
            <AuthProvider>
              <ToastProvider>
                <Screen navigation={navigation} route={{ params }} />
              </ToastProvider>
            </AuthProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    );
    return navigation;
  };

  it('banner form adds a banner; the switch takes one off the home page', async () => {
    await as('admin_dev');
    await show(AdminBannersScreen);
    await press('banner-add');
    await press('banner-save'); // empty → error, nothing saved
    expect(screen.getByText('Enter a title (2–60 characters).')).toBeTruthy();
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('banner-title'), 'Weekend deals');
    });
    await press('banner-save');
    const added = await until(() => screen.queryAllByText('Weekend deals').length && screen.queryByTestId('banner-title') === null);
    expect(added).toBeTruthy();
    const b = (await admin.getBanners()).find((x) => x.title === 'Weekend deals');
    expect((await home()).banners.map((x) => x.title)).toContain('Weekend deals');
    await act(async () => {
      fireEvent(await until(() => screen.queryByTestId(`banner-toggle-${b.id}`)), 'valueChange', false);
    });
    await settle(1200);
    expect((await home()).banners.map((x) => x.title)).not.toContain('Weekend deals');
  });

  it('product list opens a product and filters by category', async () => {
    await as('admin_dev');
    const nav = await show(AdminCatalogueScreen, { tab: 'products' });
    await press('prod-by-category');
    await press('pick-category-cat_dairy');
    await press('product-p_milk');
    expect(nav.navigate).toHaveBeenCalledWith('AdminProductDetail', { id: 'p_milk' });
    await until(() => !screen.queryByTestId('product-p_tea'));
    expect(screen.queryByTestId('product-p_tea')).toBeNull();
  });

  it('a product in several sizes: one row, sizes on its page, edited per size, hidden as a whole', async () => {
    await as('shop_dev');
    const made = await shop.createProduct({ name: 'Gold Rice', categoryId: 'cat_staples', description: '', sizes: [{ unitLabel: '1 kg', price: 95, stock: 25 }, { unitLabel: '5 kg', price: 450, stock: 0 }] });
    await shop.updateProduct(made.id, { sizes: [{ id: made.sizes[1].id, mrp: 480 }] }); // the shop's own MRP
    const [one, five] = made.sizes;
    await as('admin_dev');
    const nav = await show(AdminCatalogueScreen, { tab: 'products' });
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('admin-product-search'), 'Gold Rice');
    });
    expect(await until(() => screen.queryByText(/^2 sizes, /))).toBeTruthy();
    await until(() => !screen.queryByTestId('product-p_milk'));
    expect(screen.getByText('₹95 – ₹450')).toBeTruthy();
    await press(`hide-${one.productId}`);
    expect(screen.getByText(/This covers all 2 sizes\.$/)).toBeTruthy();
    await press(`product-${one.productId}`);
    expect(nav.navigate).toHaveBeenCalledWith('AdminProductDetail', { id: one.productId });
    await screen.unmount();

    await show(AdminProductScreen, { id: one.productId });
    await press('prod-edit');
    expect(screen.queryByTestId('prod-unitLabel')).toBeNull(); // pack size and MRP are per size
    expect(screen.queryByTestId('prod-mrp')).toBeNull();
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('prod-name'), 'Gold Rice Star');
    });
    await press('prod-save');
    await until(() => !screen.queryByTestId('prod-save'));
    await press(`size-edit-${five.productId}`);
    expect(screen.queryByTestId('prod-name')).toBeNull();
    await act(async () => {
      fireEvent.changeText(screen.getByTestId('prod-mrp'), '500');
    });
    await press('prod-save');
    await until(() => !screen.queryByTestId('prod-save'));
    const detail = await admin.getProduct(one.productId);
    expect([detail.name, detail.sizes.map((s) => [s.unitLabel, s.mrp])]).toEqual(['Gold Rice Star', [['1 kg', 95], ['5 kg', 500]]]);

    await press('prod-hide');
    await press('prod-hide-reason-misleading');
    await press('prod-hide-reason-confirm');
    expect(await until(() => screen.queryByTestId('prod-restore'))).toBeTruthy();
    await as('shop_dev');
    expect((await shop.getProduct(one.id)).sizes.map((s) => s.isActive)).toEqual([false, false]);
  });

  it('product page hides a product only after a reason', async () => {
    await as('admin_dev');
    await show(AdminProductScreen, { id: 'p_curd' });
    await press('prod-hide');
    await press('prod-hide-reason-misleading');
    await press('prod-hide-reason-confirm');
    expect(await until(() => screen.queryByTestId('prod-restore'))).toBeTruthy();
    expect((await admin.getProduct('p_curd')).blocked).toBe(true);
  });

  it('shopkeeper list → profile → suspend with a reason → status and history update', async () => {
    await as('admin_dev');
    const keeper = await person(shopkeepers, 'shop_dev');
    const nav = await show(AdminStoresScreen, { tab: 'active' });
    await press(`shopkeeper-${keeper.id}`);
    expect(nav.navigate).toHaveBeenCalledWith('AdminUserDetail', { id: keeper.id });
    await screen.unmount();
    await show(AdminUserDetailScreen, { id: keeper.id });
    await press('user-suspend');
    await press('suspend-fraud');
    await press('suspend-confirm');
    expect(await until(() => screen.queryByTestId('user-reinstate'))).toBeTruthy();
    expect(screen.getByText('Account status history')).toBeTruthy();
    expect((await admin.getUser(keeper.id)).status).toBe('suspended');
  });

  it('reads banner dates strictly', () => {
    expect(dayToIso('')).toBeNull();
    expect(dayToIso('2026-02-31')).toBeUndefined();
    expect(dayToIso('20-10-2026')).toBeUndefined();
    expect(new Date(dayToIso('2026-10-20', true)).getDate()).toBe(20);
  });
});

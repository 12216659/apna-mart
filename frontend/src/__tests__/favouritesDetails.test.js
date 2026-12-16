// F5: favourites API (dev mock, draft contract), store product filters, product details screen
// and favourites screen behaviour.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import '../i18n';
import * as auth from '../services/authService';
import * as favouriteService from '../services/favouriteService';
import * as stores from '../services/storeService';
import * as storage from '../services/storageService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { STORAGE_KEYS } from '../config/constants';
import { applyToggle } from '../hooks/useFavourites';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../components/common';
import ProductDetailsScreen, { discountPercent } from '../screens/customer/product/ProductDetailsScreen';
import FavouritesScreen, { productUnavailableReason } from '../screens/customer/favourites/FavouritesScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));

// The shared Header reads navigation from context; screens get a plain mock instead.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => false, goBack: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.setTimeout(30000);

const FAR = { latitude: 12.9716, longitude: 77.5946 }; // Bengaluru – no stores within 500 m

async function firstInStock(storeId) {
  const items = (await stores.getStoreProducts(storeId, DEV_AREA, { inStock: true }, { pageSize: 50 })).items;
  return items.find((p) => p.availableQuantity >= 3);
}

beforeEach(async () => {
  await resetMockDb();
  await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
});

describe('favourites API', () => {
  it('saves and removes stores and store-specific products (idempotent, newest first)', async () => {
    const p = await firstInStock('st_dev2');
    await favouriteService.addFavourite('stores', 'st_dev1');
    await favouriteService.addFavourite('stores', 'st_dev2');
    await favouriteService.addFavourite('stores', 'st_dev2'); // no duplicate
    await favouriteService.addFavourite('products', p.id);

    let fav = await favouriteService.getFavourites(DEV_AREA);
    expect(fav.stores.map((s) => s.id)).toEqual(['st_dev2', 'st_dev1']);
    expect(fav.products).toHaveLength(1);
    expect(fav.products[0]).toMatchObject({ id: p.id, storeId: 'st_dev2', productId: p.productId, price: p.price, inRange: true });

    await favouriteService.removeFavourite('stores', 'st_dev2');
    await favouriteService.removeFavourite('stores', 'st_dev2'); // idempotent
    fav = await favouriteService.getFavourites(DEV_AREA);
    expect(fav.stores.map((s) => s.id)).toEqual(['st_dev1']);
  });

  it('keeps saved items when far away but marks them out of range', async () => {
    const p = await firstInStock('st_dev1');
    await favouriteService.addFavourite('stores', 'st_dev1');
    await favouriteService.addFavourite('products', p.id);
    const fav = await favouriteService.getFavourites(FAR);
    expect(fav.stores[0]).toMatchObject({ id: 'st_dev1', inRange: false });
    expect(fav.products[0]).toMatchObject({ id: p.id, inRange: false });
  });

  it('rejects unknown ids and requires login', async () => {
    await expect(favouriteService.addFavourite('stores', 'st_nope')).rejects.toMatchObject({ status: 404 });
    await expect(favouriteService.addFavourite('products', 'sp_nope')).rejects.toMatchObject({ status: 404 });
    await auth.logout();
    await expect(favouriteService.getFavourites(DEV_AREA)).rejects.toMatchObject({ status: 401 });
  });

  it('keeps favourites separate per user', async () => {
    await favouriteService.addFavourite('stores', 'st_dev1');
    await auth.logout();
    await auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
    expect((await favouriteService.getFavourites(DEV_AREA)).stores).toEqual([]);
  });
});

describe('store product filters', () => {
  it('sorts by price within in-stock first, and filters in-stock only', async () => {
    const asc = (await stores.getStoreProducts('st_dev2', DEV_AREA, { sort: 'price_asc', inStock: true }, { pageSize: 50 })).items;
    expect(asc.length).toBeGreaterThan(3);
    expect(asc.every((p) => p.stockStatus !== 'out_of_stock')).toBe(true);
    expect(asc.map((p) => p.price)).toEqual([...asc.map((p) => p.price)].sort((a, b) => a - b));

    const desc = (await stores.getStoreProducts('st_dev2', DEV_AREA, { sort: 'price_desc' }, { pageSize: 50 })).items;
    const firstOut = desc.findIndex((p) => p.stockStatus === 'out_of_stock');
    const inStock = firstOut === -1 ? desc : desc.slice(0, firstOut);
    expect(inStock.map((p) => p.price)).toEqual([...inStock.map((p) => p.price)].sort((a, b) => b - a));
    if (firstOut !== -1) expect(desc.slice(firstOut).every((p) => p.stockStatus === 'out_of_stock')).toBe(true);
  });
});

describe('pure helpers', () => {
  it('derives a display discount only when MRP is higher', () => {
    expect(discountPercent(32, 40)).toBe(20);
    expect(discountPercent(28, 28)).toBe(0);
    expect(discountPercent(50, null)).toBe(0);
    expect(discountPercent(45, 50)).toBe(10);
  });

  it('applies optimistic toggles without duplicates', () => {
    const start = { stores: [{ id: 'a' }], products: [] };
    const added = applyToggle(start, 'stores', { id: 'b', name: 'B' }, true);
    expect(added.stores.map((s) => s.id)).toEqual(['b', 'a']);
    expect(applyToggle(added, 'stores', { id: 'b' }, true).stores).toHaveLength(2);
    expect(applyToggle(added, 'stores', { id: 'a' }, false).stores.map((s) => s.id)).toEqual(['b']);
    expect(applyToggle(undefined, 'products', { id: 'x' }, true).products[0]).toMatchObject({ id: 'x', inRange: true });
  });

  it('explains why a favourite product cannot be ordered', () => {
    const t = (k) => k;
    expect(productUnavailableReason({ inRange: false, storeIsOpen: true }, t)).toBe('favourites.outOfRange');
    expect(productUnavailableReason({ inRange: true, storeIsOpen: false }, t)).toBe('cart.storeClosed');
    expect(productUnavailableReason({ inRange: true, storeIsOpen: true }, t)).toBeNull();
  });
});

describe('screens', () => {
  const nav = () => ({ navigate: jest.fn(), push: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setParams: jest.fn() });
  const wrap = (ui) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LanguageProvider>
          <AuthProvider>
            <LocationProvider>
              <CartProvider>
                <ToastProvider>{ui}</ToastProvider>
              </CartProvider>
            </LocationProvider>
          </AuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    );

  beforeEach(async () => {
    await storage.setJSON(STORAGE_KEYS.SELECTED_LOCATION, { ...DEV_AREA });
  });
  // A test can end while the app's session restore is still in flight; let it land before the next
  // test resets the backend, or its late 401 signs the next test out.
  afterEach(() => new Promise((r) => setTimeout(r, 1000)));

  it('product details shows backend values and toggles the favourite', async () => {
    const p = await firstInStock('st_dev2');
    await wrap(<ProductDetailsScreen navigation={nav()} route={{ params: { storeId: 'st_dev2', productId: p.productId } }} />);
    expect(await screen.findByText(p.name, {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getAllByText(/Fresh Mart Supermarket/).length).toBeGreaterThan(0);
    expect(screen.getByTestId('details-add')).toBeTruthy();

    const heart = await screen.findByTestId('product-favourite', {}, { timeout: 4000 });
    await act(async () => {
      fireEvent.press(heart);
    });
    await waitFor(async () => expect((await favouriteService.getFavourites(DEV_AREA)).products.map((x) => x.id)).toContain(p.id), { timeout: 4000 });
  });

  it('product details explains a product outside the store range', async () => {
    await storage.setJSON(STORAGE_KEYS.SELECTED_LOCATION, { ...FAR });
    await wrap(<ProductDetailsScreen navigation={nav()} route={{ params: { storeId: 'st_dev2', productId: 'p_milk' } }} />);
    expect(await screen.findByText("This store doesn't deliver to your selected location.", {}, { timeout: 4000 })).toBeTruthy();
  });

  it('favourites screen lists saved products and shows an empty stores tab', async () => {
    const p = await firstInStock('st_dev1');
    await favouriteService.addFavourite('products', p.id);
    const navigation = nav();
    await wrap(<FavouritesScreen navigation={navigation} />);
    expect(await screen.findByText(p.name, {}, { timeout: 4000 })).toBeTruthy();
    await fireEvent.press(screen.getByText('Stores'));
    expect(await screen.findByText('No favourite stores yet')).toBeTruthy();
  });
});

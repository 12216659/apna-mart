// Customer screens for products sold in several sizes: cards, the size sheet, the product page and favourites.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as cart from '../services/cartService';
import { addFavourite } from '../services/favouriteService';
import * as shop from '../services/shopService';
import * as storage from '../services/storageService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { STORAGE_KEYS } from '../config/constants';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { CartProvider } from '../context/CartContext';
import { ToastProvider } from '../components/common';
import SizePickerProvider from '../components/product/SizePickerProvider';
import FavouritesScreen from '../screens/customer/favourites/FavouritesScreen';
import ProductDetailsScreen from '../screens/customer/product/ProductDetailsScreen';
import SearchScreen from '../screens/customer/search/SearchScreen';
import StoreDetailsScreen from '../screens/customer/stores/StoreDetailsScreen';
import { hasHigherPrices } from '../utils/sizes';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.setTimeout(60000);
const SLOW = { timeout: 10000 };
const STORE = 'st_dev2';
const nav = { navigate: jest.fn(), push: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setParams: jest.fn() };
const SignedIn = ({ children }) => (useAuth().user ? children : null);
const open = (Screen, params = {}) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })}>
        <LanguageProvider>
          <AuthProvider>
            <LocationProvider>
              <CartProvider>
                <ToastProvider>
                  <SizePickerProvider>
                    <SignedIn>
                      <Screen navigation={nav} route={{ params }} />
                    </SignedIn>
                  </SizePickerProvider>
                </ToastProvider>
              </CartProvider>
            </LocationProvider>
          </AuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
const press = (node) => act(async () => fireEvent.press(node));
const lines = async () => ((await cart.getCart()).shops[0]?.items || []).map((i) => [i.unitLabel, i.quantity]);

let rice;
beforeEach(async () => {
  jest.clearAllMocks();
  await resetMockDb();
  await auth.logout().catch(() => {});
  await auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
  rice = await shop.createProduct({
    name: 'Gold Rice',
    categoryId: 'cat_staples',
    description: '',
    sizes: [{ unitLabel: '1 kg', price: 95, stock: 25 }, { unitLabel: '5 kg', price: 450, mrp: 500, stock: 1 }, { unitLabel: '10 kg', price: 850, stock: 0 }],
  });
  await auth.logout();
  await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
  await storage.setJSON(STORAGE_KEYS.SELECTED_LOCATION, DEV_AREA);
});

it('store: one card "3 sizes · from"; Add asks for the size, and the card then counts all sizes', async () => {
  await open(StoreDetailsScreen, { storeId: STORE });
  await screen.findByTestId('store-search', {}, SLOW);
  await act(async () => fireEvent.changeText(screen.getByTestId('store-search'), 'Gold Rice'));
  expect(await screen.findByLabelText('Gold Rice, 3 sizes, from ₹95', {}, SLOW)).toBeTruthy();
  expect(screen.getByText('3 sizes')).toBeTruthy();
  await press(screen.getByLabelText('Add Gold Rice to cart'));
  expect(screen.getByText('Choose a size')).toBeTruthy();
  expect(await lines()).toEqual([]);
  expect(screen.queryByTestId(`pick-size-${rice.sizes[2].productId}`)).toBeNull(); // sold out
  await press(screen.getByTestId(`pick-size-${rice.sizes[0].productId}`));
  await waitFor(async () => expect(await lines()).toEqual([['1 kg', 1]]), SLOW);
  await press(screen.getByTestId(`pick-size-${rice.sizes[1].productId}`));
  await waitFor(async () => expect(await lines()).toEqual([['1 kg', 1], ['5 kg', 1]]), SLOW);
  await press(screen.getByTestId('size-picker-done'));
  expect(screen.queryByText('Choose a size')).toBeNull();
  // The card shows 2; its + asks again, because it can't know which size is meant.
  await press(await screen.findByLabelText('Increase quantity', {}, SLOW));
  expect(screen.getByText('Choose a size')).toBeTruthy();
  expect(await lines()).toEqual([['1 kg', 1], ['5 kg', 1]]);
});

it('product page: size buttons change price and stock, and Add adds that size', async () => {
  await open(ProductDetailsScreen, { storeId: STORE, productId: rice.sizes[0].productId });
  const five = await screen.findByTestId(`size-${rice.sizes[1].productId}`, {}, SLOW);
  expect(screen.getByTestId(`size-${rice.sizes[0].productId}`)).toBeChecked();
  await press(five);
  expect(screen.getByTestId(`size-${rice.sizes[1].productId}`)).toBeChecked();
  expect(screen.getAllByText('Only 1 left').length).toBeGreaterThan(0);
  await press(screen.getByTestId('details-add'));
  await waitFor(async () => expect(await lines()).toEqual([['5 kg', 1]]), SLOW);
  await press(screen.getByTestId(`size-${rice.sizes[2].productId}`));
  expect(screen.getByTestId('details-add')).toBeDisabled();
  expect(screen.queryByText('More from this store')).toBeTruthy();
  expect(screen.getAllByText('Gold Rice')).toHaveLength(1); // not listed again under "more"
});

it('favourites keep the exact size and add it without asking; search asks', async () => {
  await addFavourite('products', rice.sizes[1].id);
  const view = await open(FavouritesScreen);
  expect(await screen.findByText(/^5 kg · /, {}, SLOW)).toBeTruthy();
  await press(screen.getByLabelText('Add Gold Rice to cart'));
  await waitFor(async () => expect(await lines()).toEqual([['5 kg', 1]]), SLOW);
  await act(async () => view.unmount());

  await open(SearchScreen);
  await screen.findByTestId('search-input', {}, SLOW);
  await act(async () => fireEvent.changeText(screen.getByTestId('search-input'), 'Gold Rice'));
  expect(await screen.findByText(/^3 sizes · /, {}, SLOW)).toBeTruthy();
  await press(await screen.findByLabelText('Increase quantity', {}, SLOW));
  expect(screen.getByText('Choose a size')).toBeTruthy();
});

it('"from" is shown only when it is true', () => {
  const v = (price, stockStatus = 'in_stock') => ({ price, stockStatus });
  expect(hasHigherPrices({ price: 95, variants: [v(95), v(450)] })).toBe(true);
  expect(hasHigherPrices({ price: 95, variants: [v(95), v(95)] })).toBe(false);
  expect(hasHigherPrices({ price: 450, variants: [v(95), v(450)] })).toBe(false); // a cheaper size is on sale
  expect(hasHigherPrices({ price: 450, variants: [v(95, 'out_of_stock'), v(450), v(850)] })).toBe(true);
  expect(hasHigherPrices({ price: 95, variants: [] })).toBe(false);
});

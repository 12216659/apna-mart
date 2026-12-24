// Shopkeeper screens for products sold in several sizes: the Add / Edit form, the product row and the stock sheet.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as shop from '../services/shopService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { ToastProvider } from '../components/common';
import ProductFormScreen, { sizesPayload } from '../screens/shopkeeper/ProductFormScreen';
import ShopProductsScreen from '../screens/shopkeeper/ShopProductsScreen';
import { productSizesSchema } from '../validation/shopSchemas';
import { measureOf } from '../config/constants';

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

const providers = ({ children }) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })}>
      <LanguageProvider>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const nav = { navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn() };
const SignedIn = ({ children }) => (useAuth().user ? children : null);
const openForm = (id) => render(<SignedIn><ProductFormScreen navigation={nav} route={{ params: id ? { id } : undefined }} /></SignedIn>, { wrapper: providers });
const press = (node) => act(async () => fireEvent.press(node));
const type = (id, value) => act(async () => fireEvent.changeText(screen.getByTestId(id), value));
const value = (id) => screen.getByTestId(id).props.value;
const find = async () => (await shop.getProducts({ q: 'Gold Rice' })).items;
/** Chooses a weight from the dropdown; `shownUnit` is the one it shows. */
const pickUnit = async (id, label) => {
  await press(screen.getByTestId(id));
  await press(screen.getByTestId(`${id}-option-${label}`));
};
const pickMeasure = (key) => press(screen.getByTestId(`pf-measure-${key}`));
const measureChosen = (key) => screen.getByTestId(`pf-measure-${key}`).props.accessibilityState.selected;
const shownUnit = (id) => screen.getByTestId(id).props.accessibilityValue.text;
const RICE = { name: 'Gold Rice', categoryId: 'cat_staples', description: '', sizes: [{ unitLabel: '1 kg', price: 95, stock: 25 }, { unitLabel: '5 kg', price: 450, stock: 2 }] };

beforeEach(async () => {
  jest.clearAllMocks();
  await resetMockDb();
  await auth.logout().catch(() => {});
  await auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
});

it('adds a product in several sizes, keeping what was typed for one size', async () => {
  await openForm();
  await screen.findByTestId('pf-cat-cat_staples', {}, SLOW);
  await type('pf-name', 'Gold Rice');
  await pickMeasure('weight');
  await pickUnit('pf-unit', '1 kg');
  await type('pf-price', '95');
  await press(screen.getByTestId('pf-cat-cat_staples'));
  await press(screen.getByText('Several sizes'));
  expect(screen.queryByTestId('pf-price')).toBeNull();
  expect([shownUnit('pf-size-0-unit'), value('pf-size-0-price')]).toEqual(['1 kg', '95']);
  expect(screen.queryByText('Enter the size, e.g. 1 kg.')).toBeNull(); // a new row starts without errors
  await type('pf-size-0-stock', '25');
  await press(screen.getByTestId('pf-size-1-unit'));
  expect(screen.queryByTestId('pf-size-1-unit-option-1 kg')).toBeNull(); // the first size has it
  expect(screen.queryByTestId('pf-size-1-unit-option-1 L')).toBeNull(); // weights only
  expect(screen.queryByTestId('pf-size-1-unit-option-__other__')).toBeNull(); // no typing your own
  await press(screen.getByTestId('pf-size-1-unit-option-5 kg'));
  expect(measureChosen('weight')).toBe(true); // kept from one size
  await type('pf-size-1-price', '450');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  const [p] = await find();
  expect(p.sizes.map((s) => [s.unitLabel, s.price, s.availableQuantity])).toEqual([['1 kg', 95, 25], ['5 kg', 450, 0]]);
});

it('edits sizes, adds one and removes one; restocking keeps unsaved edits', async () => {
  const made = await shop.createProduct({ ...RICE, sizes: [...RICE.sizes, { unitLabel: '10 kg', price: 850, stock: 3 }] });
  await openForm(made.id);
  await screen.findByTestId('pf-size-2-price', {}, SLOW);
  expect([0, 1, 2].map((i) => value(`pf-size-${i}-stock`))).toEqual(['25', '2', '3']);
  await type('pf-size-0-stock', '30');
  await type('pf-size-0-price', '120');
  await press(screen.getByTestId('pf-size-1-adjust'));
  await type('adjust-amount', '6');
  await press(screen.getByTestId('adjust-save'));
  await waitFor(async () => expect((await shop.getProduct(made.sizes[1].id)).availableQuantity).toBe(8), SLOW);
  await waitFor(() => expect(screen.queryByTestId('adjust-save')).toBeNull(), SLOW);
  expect(value('pf-size-0-price')).toBe('120');
  await waitFor(() => expect([value('pf-size-0-stock'), value('pf-size-1-stock')]).toEqual(['30', '8']), SLOW); // follows, unless typed over

  await press(screen.getByTestId('pf-size-2-remove'));
  await press(screen.getByText('Remove size'));
  await waitFor(() => expect(screen.queryByTestId('pf-size-2-unit')).toBeNull(), SLOW);
  await press(screen.getByTestId('pf-size-add'));
  expect(shownUnit('pf-size-1-unit')).toBe('5 kg');
  await pickUnit('pf-size-2-unit', '2 kg');
  await type('pf-size-2-price', '1600');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  expect((await find())[0].sizes.map((s) => [s.unitLabel, s.price, s.availableQuantity])).toEqual([['1 kg', 120, 30], ['5 kg', 450, 8], ['2 kg', 1600, 0]]);
});

it('gives a one-size product more sizes, and goes back when the new row is dropped', async () => {
  const single = await shop.createProduct({ name: 'Gold Rice', unitLabel: '500 g', categoryId: 'cat_staples', description: '', price: 40, mrp: null, stock: 5 });
  await openForm(single.id);
  await waitFor(() => expect(value('pf-price')).toBe('40'), SLOW);
  await press(screen.getByText('Several sizes'));
  expect(shownUnit('pf-size-0-unit')).toBe('500 g');
  expect(screen.queryByTestId('pf-size-0-remove')).toBeNull(); // that would delete the product itself
  await press(screen.getByTestId('pf-size-1-remove'));
  expect(shownUnit('pf-unit')).toBe('500 g');
  await press(screen.getByText('Several sizes'));
  await pickUnit('pf-size-1-unit', '1 kg');
  await type('pf-size-1-price', '75');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  const [p] = await find();
  expect([p.id, p.sizes.map((s) => s.unitLabel)]).toEqual([single.id, ['500 g', '1 kg']]);
});

it('becomes an ordinary product when the shown size is removed and one is left; delete removes every size', async () => {
  const made = await shop.createProduct(RICE);
  const { rerender } = await openForm(made.id);
  nav.setParams.mockImplementation(({ id }) => rerender(<SignedIn><ProductFormScreen navigation={nav} route={{ params: { id } }} /></SignedIn>));
  await press(await screen.findByTestId('pf-size-0-remove', {}, SLOW));
  await press(screen.getByText('Remove size'));
  await waitFor(() => expect(shownUnit('pf-unit')).toBe('5 kg'), SLOW);
  expect(value('pf-price')).toBe('450');
  expect((await find()).map((p) => [p.unitLabel, p.sizes])).toEqual([['5 kg', []]]);
  await auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
  const again = await shop.updateProduct(made.sizes[1].id, { sizes: [{ unitLabel: '2 kg', price: 180, stock: 1 }] });
  await shop.deleteProduct(again.id, { allSizes: true });
  expect(await find()).toEqual([]);
});

it('Products shows one row with the price range; the switch covers all sizes', async () => {
  const made = await shop.createProduct(RICE);
  await render(<SignedIn><ShopProductsScreen navigation={nav} route={{}} /></SignedIn>, { wrapper: providers });
  await screen.findByTestId('product-search', {}, SLOW);
  await type('product-search', 'Gold Rice');
  expect(await screen.findByText(/^2 sizes · ₹95 – ₹450$/, {}, SLOW)).toBeTruthy();
  expect(screen.getByText('1 size low or out of stock')).toBeTruthy();
  await act(async () => fireEvent(screen.getByLabelText('Show Gold Rice to customers'), 'valueChange', false));
  expect(await screen.findByText('Hide Gold Rice?')).toBeTruthy(); // asks before hiding
  expect((await shop.getProduct(made.id)).sizes.every((s) => s.isActive)).toBe(true);
  await press(screen.getByText('Yes'));
  await waitFor(async () => expect((await shop.getProduct(made.id)).sizes.map((s) => s.isActive)).toEqual([false, false]), SLOW);
});

it('checks every size and sends only what each one may change', () => {
  const row = { unitLabel: '1 kg', price: '95', mrp: '', stock: '3', lowStockThreshold: '5', isActive: true };
  const form = (sizes) => ({ name: 'Gold Rice', brand: '', categoryId: 'cat_staples', description: '', subcategory: '', imageUrl: null, several: true, sizes });
  const paths = (sizes) => productSizesSchema.safeParse(form(sizes)).error?.issues.map((i) => i.path.join('.')) ?? [];
  expect(paths([row])).toEqual(['sizes']);
  expect(paths(Array.from({ length: 11 }, (_, i) => ({ ...row, unitLabel: `${i}` })))).toEqual(['sizes']);
  expect(paths([{ ...row, price: '0' }, { ...row, unitLabel: '5 kg', mrp: '10', stock: 'x' }])).toEqual(expect.arrayContaining(['sizes.0.price', 'sizes.1.mrp', 'sizes.1.stock']));
  const ok = productSizesSchema.parse(form([{ ...row, id: 'sp_1' }, { ...row, unitLabel: '5 kg' }]));
  const sent = sizesPayload(ok).sizes;
  expect(sent[0]).toEqual({ id: 'sp_1', unitLabel: '1 kg', price: 95, mrp: null, lowStockThreshold: 5, isActive: true });
  expect(sent[1]).toEqual({ unitLabel: '5 kg', price: 95, mrp: null, stock: 3, lowStockThreshold: 5, isActive: true });
  expect(Object.keys(sizesPayload(ok, { isCustom: false }))).toEqual(['description', 'sizes']); // Apna Mart's details are not sent
  expect(sizesPayload(ok, { saved: [{ id: 'sp_1', availableQuantity: 5 }] }).sizes[0].stockChange).toBe(-2);
  expect(sizesPayload(ok, { isBlocked: true }).sizes[0]).not.toHaveProperty('isActive');
});

it('works out the measurement of a saved size', () => {
  expect([measureOf('500 g'), measureOf('2 L'), measureOf('24 pcs'), measureOf('50 g'), measureOf('10 kg'), measureOf('1 bunch')]).toEqual(['weight', 'volume', 'count', 'weight', 'weight', '']);
});

it('picks a measurement first; the size list follows it and a change clears the size', async () => {
  await openForm();
  await screen.findByTestId('pf-cat-cat_staples', {}, SLOW);
  expect(screen.getByTestId('pf-unit').props.accessibilityState.disabled).toBe(true);
  expect(shownUnit('pf-unit')).toBe('Choose weight, volume or count first');
  await pickMeasure('volume');
  await press(screen.getByTestId('pf-unit'));
  expect(screen.getByTestId('pf-unit-option-100 ml')).toBeTruthy();
  expect(screen.queryByTestId('pf-unit-option-100 g')).toBeNull();
  await press(screen.getByTestId('pf-unit-option-1 L'));
  expect(shownUnit('pf-unit')).toBe('1 L');
  await pickMeasure('count');
  expect(shownUnit('pf-unit')).toBe('Choose a size');
  await press(screen.getByTestId('pf-unit'));
  expect(screen.getAllByTestId(/^pf-unit-option-/).map((n) => n.props.testID.replace('pf-unit-option-', ''))).toEqual(['2 pcs', '4 pcs', '6 pcs', '12 pcs', '24 pcs']);
});

it('keeps the description of a shop product to 30 characters', async () => {
  await openForm();
  await screen.findByTestId('pf-cat-cat_staples', {}, SLOW);
  await type('pf-name', 'Gold Rice');
  await press(screen.getByTestId('pf-cat-cat_staples'));
  await type('pf-price', '95');
  await pickMeasure('weight');
  await pickUnit('pf-unit', '1 kg');
  await type('pf-description', 'x'.repeat(31));
  await press(screen.getByTestId('pf-save'));
  expect(await screen.findByText('Keep it to 30 characters.', {}, SLOW)).toBeTruthy();
  await type('pf-description', 'Fresh from the farm');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  expect((await find())[0]).toMatchObject({ unitLabel: '1 kg', description: 'Fresh from the farm' });
});

it('saves an Apna Mart product whose description is long', async () => {
  const { items } = await shop.getProducts({});
  const details = await Promise.all(items.filter((p) => !p.isCustom).map((p) => shop.getProduct(p.id)));
  const catalogue = details.find((p) => p.description.length > 30);
  await openForm(catalogue.id);
  await screen.findByTestId('pf-price', {}, SLOW);
  await type('pf-price', String(catalogue.price + 1));
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  expect((await shop.getProduct(catalogue.id)).price).toBe(catalogue.price + 1);
});

it('opens an older product with a size that is not in the lists and saves it unchanged', async () => {
  const old = await shop.createProduct({ name: 'Gold Rice', unitLabel: '50 g', categoryId: 'cat_staples', description: '', price: 10, mrp: null, stock: 5 });
  await openForm(old.id);
  await waitFor(() => expect(shownUnit('pf-unit')).toBe('50 g'), SLOW);
  expect(measureChosen('weight')).toBe(true);
  await type('pf-price', '8');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  expect((await shop.getProduct(old.id))).toMatchObject({ unitLabel: '50 g', price: 8 });
});

it('lets an older shop product keep a description longer than 30 characters', async () => {
  const long = 'Hand-picked long grain rice from Telangana'; // 42 characters, saved before the limit
  const old = await shop.createProduct({ name: 'Gold Rice', unitLabel: '1 kg', categoryId: 'cat_staples', description: long, price: 90, mrp: null, stock: 5 });
  await openForm(old.id);
  await waitFor(() => expect(value('pf-description')).toBe(long), SLOW);
  await type('pf-price', '80');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  expect(await shop.getProduct(old.id)).toMatchObject({ description: long, price: 80 });
});

it('asks for a measurement when saving without one', async () => {
  await openForm();
  await screen.findByTestId('pf-cat-cat_staples', {}, SLOW);
  await press(screen.getByTestId('pf-save'));
  expect(await screen.findByText('Choose weight, volume or count first.', {}, SLOW)).toBeTruthy();
});

it('opens an older product sold as "1 bunch" and saves it unchanged', async () => {
  const old = await shop.createProduct({ name: 'Gold Rice', unitLabel: '1 bunch', categoryId: 'cat_staples', description: '', price: 10, mrp: null, stock: 5 });
  await openForm(old.id);
  await waitFor(() => expect(shownUnit('pf-unit')).toBe('1 bunch'), SLOW);
  await type('pf-price', '9');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  expect(await shop.getProduct(old.id)).toMatchObject({ unitLabel: '1 bunch', price: 9 });
});

it('shows an Apna Mart product in the layout of the Add page, with only the details above "How is it sold?" locked', async () => {
  const p = (await shop.getProducts({ q: 'Aloo Bhujia' })).items[0];
  await openForm(p.id);
  await waitFor(() => expect(value('pf-name')).toBe('Aloo Bhujia'), SLOW);
  await screen.findByTestId('pf-cat-cat_snacks', {}, SLOW);
  for (const id of ['pf-name', 'pf-brand', 'pf-subcategory']) expect(screen.getByTestId(id).props.editable).toBe(false);
  for (const id of ['pf-cat-cat_snacks', 'pf-measure-weight']) expect(screen.getByTestId(id).props.accessibilityState.disabled).toBe(true);
  expect(screen.queryByTestId('pf-photo')).toBeNull();
  expect(screen.queryByText('Product photo')).toBeNull(); // the stock and the note stand beside the photo
  expect(screen.getByText(/come from the Apna Mart catalogue/)).toBeTruthy();
  expect([value('pf-brand'), shownUnit('pf-unit'), measureChosen('weight'), value('pf-current-stock')]).toEqual(['Haldiram', '200 g', true, String(p.availableQuantity)]);
  await pickUnit('pf-unit', '250 g');
  await type('pf-description', 'Fresh pack');
  await type('pf-current-stock', String(p.availableQuantity + 5));
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  expect(await shop.getProduct(p.id)).toMatchObject({ unitLabel: '250 g', description: 'Fresh pack', availableQuantity: p.availableQuantity + 5, price: p.price });
});

it('sells an Apna Mart product in several sizes: every size can be edited, the details above stay locked', async () => {
  const p = (await shop.getProducts({ q: 'Aloo Bhujia' })).items[0];
  await openForm(p.id);
  await waitFor(() => expect(value('pf-name')).toBe('Aloo Bhujia'), SLOW);
  await press(screen.getByText('Several sizes'));
  expect([shownUnit('pf-size-0-unit'), value('pf-size-0-price')]).toEqual(['200 g', String(p.price)]);
  const off = (id) => Boolean(screen.getByTestId(id).props.accessibilityState.disabled);
  expect(['pf-size-0-unit', 'pf-measure-weight', 'pf-size-1-unit'].map(off)).toEqual([false, true, false]);
  expect(screen.getByTestId('pf-name').props.editable).toBe(false);
  await pickUnit('pf-size-1-unit', '500 g');
  await type('pf-size-1-price', '130');
  await type('pf-size-1-stock', '7');
  await press(screen.getByTestId('pf-save'));
  await waitFor(() => expect(nav.goBack).toHaveBeenCalled(), SLOW);
  const saved = await shop.getProduct(p.id);
  expect(saved.sizes.map((s) => [s.unitLabel, s.price, s.availableQuantity])).toEqual([['200 g', p.price, p.availableQuantity], ['500 g', 130, 7]]);
  expect(saved.description).toBe(p.description);
});

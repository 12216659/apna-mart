// Shopkeeper functionality, phase B: dashboard totals, store availability (open / closed /
// temporarily unavailable) reaching customers, product filters, photo upload, subcategory,
// mark out of stock, delete, and cross-store isolation (dev mock, draft contract).
import { render, screen } from '@testing-library/react-native';
import { LanguageProvider } from '../context/LanguageContext';

import '../i18n';
import api from '../services/apiClient';
import * as auth from '../services/authService';
import * as shop from '../services/shopService';
import * as cart from '../services/cartService';
import * as stores from '../services/storeService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import OpenStatusBadge from '../components/store/OpenStatusBadge';
import { productPayload } from '../screens/shopkeeper/ProductFormScreen';
import { PRODUCT_FILTERS } from '../screens/shopkeeper/ShopProductsScreen';
import { AVAILABILITY } from '../screens/shopkeeper/ShopDashboardScreen';
import { productSchema } from '../validation/shopSchemas';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.setTimeout(30000);

const STORE = 'st_dev2'; // owned by shop_dev
const OTHER_STORE = 'st_dev1';
// The app has no stock history screen; the backend still records every change.
const stockHistory = async (id) => {
  const res = await api.get(`/shopkeeper/products/${id}/stock-history`);
  return (res.data ?? res).items;
};
const asCustomer = () => auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
const asShop = () => auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
const switchTo = async (login) => {
  await auth.logout();
  await login();
};
// 1×1 transparent PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('dashboard', () => {
  it('reports real store totals and availability', async () => {
    await asShop();
    const d = await shop.getDashboard();
    const all = await shop.getProducts({ pageSize: 500 });
    expect(d.store.availability).toBe('open');
    expect(d.totals.products).toBe(all.total);
    expect(d.totals).toEqual(expect.objectContaining({ orders: expect.any(Number), sales: expect.any(Number), outOfStock: expect.any(Number) }));
    expect(d.totals.outOfStock).toBe((await shop.getProducts({ stock: 'out', pageSize: 500 })).total);
  });
});

describe('store availability', () => {
  it('temporarily unavailable shows to customers and blocks ordering; reopening allows it again', async () => {
    await asShop();
    await expect(shop.updateStore({ availability: 'sometimes' })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await shop.updateStore({ availability: 'temporarily_unavailable' });
    expect((await shop.getDashboard()).store).toMatchObject({ availability: 'temporarily_unavailable', isOpen: false });

    await switchTo(asCustomer);
    expect(await stores.getStore(STORE, DEV_AREA)).toMatchObject({ availability: 'temporarily_unavailable', isOpen: false });
    const nearby = (await stores.getNearbyStores(DEV_AREA, {}, { pageSize: 50 })).items.find((s) => s.id === STORE);
    expect(nearby?.availability).toBe('temporarily_unavailable');
    const p = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true })).items[0];
    await expect(cart.addItem({ storeId: STORE, productId: p.productId, quantity: 1, fulfilment: 'pickup' }, DEV_AREA)).rejects.toMatchObject({
      code: 'STORE_CLOSED',
      details: expect.objectContaining({ availability: 'temporarily_unavailable' }),
    });

    await switchTo(asShop);
    await shop.updateStore({ availability: 'open' });
    await switchTo(asCustomer);
    await expect(cart.addItem({ storeId: STORE, productId: p.productId, quantity: 1, fulfilment: 'pickup' }, DEV_AREA)).resolves.toBeTruthy();
  });

  it('the legacy isOpen flag still maps to open / closed', async () => {
    await asShop();
    await shop.updateStore({ isOpen: false });
    expect((await shop.getDashboard()).store.availability).toBe('closed');
  });
});

describe('products', () => {
  it('filters by stock level and category', async () => {
    await asShop();
    const target = (await shop.getProducts({ stock: 'in', pageSize: 1 })).items[0];
    await shop.adjustStock(target.id, { change: -target.availableQuantity, reason: 'correction' });
    const out = (await shop.getProducts({ stock: 'out', pageSize: 500 })).items;
    expect(out.map((p) => p.id)).toContain(target.id);
    expect(out.every((p) => p.availableQuantity === 0)).toBe(true);
    const low = (await shop.getProducts({ stock: 'low', pageSize: 500 })).items;
    expect(low.every((p) => p.availableQuantity > 0 && p.availableQuantity <= p.lowStockThreshold)).toBe(true);
    const inStock = (await shop.getProducts({ stock: 'in', pageSize: 500 })).items;
    expect(inStock.every((p) => p.availableQuantity > 0)).toBe(true);
    expect(inStock.map((p) => p.id)).not.toContain(target.id);
    const byCat = (await shop.getProducts({ categoryId: target.categoryId, pageSize: 500 })).items;
    expect(byCat.length).toBeGreaterThan(0);
    expect(byCat.every((p) => p.categoryId === target.categoryId)).toBe(true);
  });

  it('marking out of stock is a recorded stock change customers see', async () => {
    await asShop();
    const p = (await shop.getProducts({ stock: 'in', pageSize: 1 })).items[0];
    const after = await shop.adjustStock(p.id, { change: -p.availableQuantity, reason: 'correction', note: 'Marked out of stock' });
    expect(after.availableQuantity).toBe(0);
    expect((await stockHistory(p.id))[0]).toMatchObject({ change: -p.availableQuantity, reason: 'correction', balance: 0 });
    await switchTo(asCustomer);
    expect((await stores.getStoreProduct(STORE, p.productId, DEV_AREA)).availableQuantity).toBe(0);
  });

  it('a shop-created product keeps its uploaded photo and subcategory', async () => {
    await asShop();
    await expect(shop.uploadProductImage({ contentType: 'image/gif', base64: PNG })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    const { imageUrl } = await shop.uploadProductImage({ contentType: 'image/png', base64: PNG });
    expect(imageUrl).toMatch(/^(data:image\/png;base64,|https?:\/\/)/);
    const created = await shop.createProduct({ name: 'Village Ghee', unitLabel: '500 ml', categoryId: 'cat_oil', subcategory: 'Desi ghee', imageUrl, price: 320, mrp: 350, stock: 6 });
    expect(created).toMatchObject({ subcategory: 'Desi ghee', imageUrl });
    await expect(shop.createProduct({ name: 'Too Long', unitLabel: '1 kg', categoryId: 'cat_oil', subcategory: 'x'.repeat(41), price: 10, stock: 1 })).rejects.toMatchObject({
      fieldErrors: { subcategory: expect.any(String) },
    });
    await switchTo(asCustomer);
    expect((await stores.getStoreProduct(STORE, created.productId, DEV_AREA)).imageUrl).toBe(imageUrl);
  });

  it('delete hides the product from the shop and customers and is recorded', async () => {
    await asShop();
    const created = await shop.createProduct({ name: 'Old Stock Biscuit', unitLabel: '100 g', categoryId: 'cat_oil', price: 20, stock: 4 });
    const before = (await shop.getDashboard()).totals.products;
    await expect(shop.deleteProduct(created.id)).resolves.toMatchObject({ deleted: true });
    expect((await shop.getProducts({ q: 'Old Stock Biscuit' })).items).toHaveLength(0);
    expect((await shop.getDashboard()).totals.products).toBe(before - 1);
    await expect(shop.deleteProduct(created.id)).rejects.toMatchObject({ status: 404 });
    await switchTo(asCustomer);
    await expect(stores.getStoreProduct(STORE, created.productId, DEV_AREA)).rejects.toMatchObject({ status: 404 });
  });

  it("a shopkeeper cannot read, edit, stock or delete another store's product", async () => {
    await asCustomer();
    const foreign = (await stores.getStoreProducts(OTHER_STORE, DEV_AREA, {})).items[0];
    await switchTo(asShop);
    await expect(shop.getProduct(foreign.id)).rejects.toMatchObject({ status: 404 });
    await expect(shop.updateProduct(foreign.id, { price: 1 })).rejects.toMatchObject({ status: 404 });
    await expect(shop.adjustStock(foreign.id, { change: 5, reason: 'restock' })).rejects.toMatchObject({ status: 404 });
    await expect(shop.deleteProduct(foreign.id)).rejects.toMatchObject({ status: 404 });
    expect((await shop.getProducts({ pageSize: 500 })).items.every((p) => p.storeId === STORE)).toBe(true);
  });
});

describe('helpers & UI', () => {
  it('product filters and store states cover the spec', () => {
    expect(PRODUCT_FILTERS.map(([key]) => key)).toEqual(expect.arrayContaining(['all', 'in', 'low', 'out']));
    expect(AVAILABILITY).toEqual(['open', 'closed', 'temporarily_unavailable']);
  });

  it('the product form sends subcategory and photo only for shop-created products', () => {
    const form = { name: 'Ghee', brand: '', unitLabel: '500 ml', categoryId: 'cat_oil', subcategory: 'Desi', imageUrl: 'data:image/png;base64,AAAA', price: '300', mrp: '', description: '', stock: '2', lowStockThreshold: '5', isActive: true };
    const v = productSchema(true).parse(form);
    expect(productPayload(v, { creating: true, isCustom: true })).toMatchObject({ subcategory: 'Desi', imageUrl: 'data:image/png;base64,AAAA' });
    expect(productPayload(v, { creating: false, isCustom: false })).not.toHaveProperty('imageUrl');
  });

  it('the customer status badge shows temporarily unavailable', async () => {
    await render(
      <LanguageProvider>
        <OpenStatusBadge isOpen={false} availability="temporarily_unavailable" />
        <OpenStatusBadge isOpen />
      </LanguageProvider>
    );
    expect(await screen.findByText('Temporarily unavailable')).toBeTruthy();
    expect(screen.getByTestId('store-status-paused')).toBeTruthy();
    expect(screen.getByTestId('store-status-open')).toBeTruthy();
  });
});

// Products sold in several sizes (1 kg / 5 kg): one entry per product for shop, customer and admin,
// while price, stock, cart and orders stay per size. Runs against the mock and the real backend.
import '../i18n';
import * as admin from '../services/adminService';
import * as auth from '../services/authService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as shop from '../services/shopService';
import * as stores from '../services/storeService';
import api from '../services/apiClient';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { orderPickup } from '../testing/shopping';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.setTimeout(60000);

const STORE = '2';
const as = async (identifier) => {
  await auth.logout().catch(() => {});
  return auth.login({ identifier, password: DEV_PASSWORD });
};
const RICE = {
  name: 'Sona Rice Gold',
  brand: 'Test',
  categoryId: 'cat_staples',
  description: 'Aged rice',
  sizes: [
    { unitLabel: '1 kg', price: 95, mrp: 100, stock: 25 },
    { unitLabel: '5 kg', price: 450, stock: 8 },
    { unitLabel: '10 kg', price: 850, stock: 0 },
  ],
};
const at = { query: { lat: DEV_AREA.latitude, lng: DEV_AREA.longitude } };
const find = async (path, query = {}) => {
  const res = await api.get(path, { query: { ...at.query, ...query } });
  return (res.data ?? res).items.filter((p) => p.name.startsWith('Sona Rice Gold'));
};
const inStore = (query) => find(`/stores/${STORE}/products`, { q: 'Sona Rice Gold', ...query });
const fieldErrors = (promise) => promise.then(() => null, (e) => e.fieldErrors);
const labels = (list) => list.map((s) => s.unitLabel);

let rice;
beforeEach(async () => {
  await resetMockDb();
  await as('shop_dev');
  rice = await shop.createProduct(RICE);
});

describe('shopkeeper', () => {
  it('adds a product with its sizes and sees one row, counted once', async () => {
    expect(rice).toMatchObject({ name: 'Sona Rice Gold', unitLabel: '1 kg', price: 95, isCustom: true });
    expect(rice.sizes.map((s) => [s.unitLabel, s.price, s.availableQuantity, s.lowStockThreshold, s.isActive])).toEqual([
      ['1 kg', 95, 25, 5, true],
      ['5 kg', 450, 8, 5, true],
      ['10 kg', 850, 0, 5, true],
    ]);
    const rows = (await shop.getProducts({ q: 'Sona Rice Gold' })).items;
    expect(rows).toHaveLength(1);
    expect(labels(rows[0].sizes)).toEqual(['1 kg', '5 kg', '10 kg']);
    // A filter finds the product when any size matches.
    expect((await shop.getProducts({ q: 'Sona Rice Gold', stock: 'out' })).items).toHaveLength(1);
    expect((await shop.getDashboard()).totals.products).toBe(29);
  });

  it('refuses wrong sizes and says which one', async () => {
    const make = (sizes) => fieldErrors(shop.createProduct({ ...RICE, sizes }));
    const [one, five] = RICE.sizes;
    expect(await make([one])).toHaveProperty('sizes');
    expect(await make([])).toHaveProperty('sizes');
    expect(await make(Array.from({ length: 11 }, (_, i) => ({ ...one, unitLabel: `${i} kg` })))).toHaveProperty('sizes');
    expect(Object.keys(await make([one, { ...five, unitLabel: ' 1 KG ' }]))).toEqual(['sizes.1.unitLabel']);
    expect(Object.keys(await make([{ ...one, price: 0 }, { ...five, mrp: 10, stock: -1 }])).sort()).toEqual(['sizes.0.price', 'sizes.1.mrp', 'sizes.1.stock']);
    expect(Object.keys(await fieldErrors(shop.createProduct({ ...RICE, name: 'x' })))).toEqual(['name']);
  });

  it('edits details once for all sizes, and prices per size, in one save', async () => {
    const [one, five, ten] = rice.sizes;
    const saved = await shop.updateProduct(rice.id, {
      name: 'Sona Rice Gold New',
      sizes: [{ id: one.id, unitLabel: '5 kg', price: 90 }, { id: five.id, unitLabel: '1 kg', isActive: false }, { unitLabel: '20 kg', price: 1600, stock: 3 }],
    });
    expect(saved.sizes.map((s) => [s.unitLabel, s.price, s.isActive])).toEqual([['5 kg', 90, true], ['1 kg', 450, false], ['10 kg', 850, true], ['20 kg', 1600, true]]);
    for (const s of saved.sizes) expect((await shop.getProduct(s.id)).name).toBe('Sona Rice Gold New');
    expect(await fieldErrors(shop.updateProduct(ten.id, { unitLabel: '20 KG' }))).toHaveProperty('unitLabel');
    expect(await fieldErrors(shop.updateProduct(rice.id, { sizes: [{ id: 'sp_other', price: 5 }] }))).toHaveProperty('sizes');
    // Nothing was half-saved by the refused changes.
    expect((await shop.getProduct(rice.id)).sizes).toEqual(saved.sizes);
  });

  it('turns a product sold in one size into several', async () => {
    const single = await shop.createProduct({ name: 'Plain Poha', unitLabel: '500 g', categoryId: 'cat_staples', description: '', price: 40, mrp: null, stock: 5 });
    expect(single.sizes).toEqual([]);
    const grown = await shop.updateProduct(single.id, { sizes: [{ id: single.id }, { unitLabel: '1 kg', price: 75, stock: 4 }] });
    expect(labels(grown.sizes)).toEqual(['500 g', '1 kg']);
    expect(grown.id).toBe(single.id);
  });

  it('removes one size, can add it again, and removes the product with every size', async () => {
    await shop.deleteProduct(rice.sizes[0].id);
    const left = (await shop.getProducts({ q: 'Sona Rice Gold' })).items[0];
    expect(labels(left.sizes)).toEqual(['5 kg', '10 kg']);
    const again = await shop.updateProduct(left.id, { sizes: [{ unitLabel: '1 kg', price: 99, stock: 1 }] });
    expect(labels(again.sizes)).toEqual(['5 kg', '10 kg', '1 kg']);
    await shop.deleteProduct(left.id, { allSizes: true });
    expect((await shop.getProducts({ q: 'Sona Rice Gold' })).items).toEqual([]);
  });

  it('restocks one size only', async () => {
    const five = rice.sizes[1];
    await shop.adjustStock(five.id, { change: 4, reason: 'restock' });
    expect((await shop.getProduct(rice.id)).sizes.map((s) => s.availableQuantity)).toEqual([25, 12, 0]);
  });
});

describe('an Apna Mart catalogue product', () => {
  const bhujia = async () => (await shop.getProducts({ q: 'Aloo Bhujia' })).items;
  const grow = async () => {
    const [p] = await bhujia();
    return shop.updateProduct(p.id, { sizes: [{ id: p.id, price: 57 }, { unitLabel: '400 g', price: 110, mrp: 120, stock: 6 }] });
  };

  it('can be sold in several sizes; its name, brand and category stay with Apna Mart', async () => {
    const p = await grow();
    expect(p).toMatchObject({ name: 'Aloo Bhujia', isCustom: false });
    expect(p.sizes.map((s) => [s.unitLabel, s.price])).toEqual([['200 g', 57], ['400 g', 110]]);
    const own = await shop.getProduct(p.sizes[1].id);
    expect(own).toMatchObject({ name: 'Aloo Bhujia', brand: p.brand, categoryId: p.categoryId, isCustom: false, availableQuantity: 6 });
    expect(own.imageUrl).toBe(p.imageUrl);
    expect(await bhujia()).toHaveLength(1);

    const change = (body) => fieldErrors(shop.updateProduct(p.id, body));
    expect(Object.keys(await change({ name: 'Mine', sizes: [{ id: p.id }] }))).toEqual(['name']);
    expect(Object.keys(await change({ sizes: [{ unitLabel: '200 G', price: 5, stock: 1 }] }))).toEqual(['sizes.0.unitLabel']);
    expect(await fieldErrors(shop.updateProduct(own.id, { name: 'Mine' }))).toHaveProperty('name');
    const renamed = await shop.updateProduct(p.id, { sizes: [{ id: p.id, unitLabel: '200 g' }, { id: own.id, unitLabel: '500 g' }] });
    expect(labels(renamed.sizes)).toEqual(['200 g', '500 g']);
  });

  it("lets a shop use its own size, description and stock without changing other shops' product", async () => {
    const history = async (id) => {
      const res = await api.get(`/shopkeeper/products/${id}/stock-history`, { auth: true });
      return (res.data ?? res).items;
    };
    const inShop = async (id) => (await stores.getStoreProducts(id, DEV_AREA, { q: 'Aloo Bhujia' })).items[0];
    await as('customer_dev');
    const others = [await inShop('1'), await inShop('3')];
    await as('shop_dev');
    const [p] = await bhujia();
    const saved = await shop.updateProduct(p.id, { unitLabel: '250 g', description: 'Fresh pack', stockChange: 4 });
    expect(saved).toMatchObject({ unitLabel: '250 g', description: 'Fresh pack', availableQuantity: p.availableQuantity + 4, isCustom: false });
    expect((await history(p.id))[0]).toMatchObject({ change: 4, reason: 'correction', balance: p.availableQuantity + 4 });
    // Never below zero, whatever was sold meanwhile.
    expect((await shop.updateProduct(p.id, { stockChange: -9999 })).availableQuantity).toBe(0);
    expect(await fieldErrors(shop.updateProduct(p.id, { stockChange: 1.5 }))).toHaveProperty('stock');
    expect(await fieldErrors(shop.updateProduct(p.id, { unitLabel: ' ' }))).toHaveProperty('unitLabel');
    // Every size of the shop has the same description, one added later too; names stay different.
    const grown = await shop.updateProduct(p.id, { sizes: [{ id: p.id, stockChange: 3 }, { unitLabel: '500 g', price: 130, stock: 2 }] });
    expect(grown.sizes.map((s) => [s.unitLabel, s.availableQuantity])).toEqual([['250 g', 3], ['500 g', 2]]);
    expect((await shop.getProduct(grown.sizes[1].id)).description).toBe('Fresh pack');
    expect(await fieldErrors(shop.updateProduct(p.id, { unitLabel: '500 G' }))).toHaveProperty('unitLabel');
    const swapped = await shop.updateProduct(p.id, { description: 'Crunchy', sizes: [{ id: p.id, unitLabel: '500 g' }, { id: grown.sizes[1].id, unitLabel: '250 g' }] });
    expect(labels(swapped.sizes)).toEqual(['500 g', '250 g']);

    await as('customer_dev');
    const mine = await stores.getStoreProduct(STORE, p.productId, DEV_AREA);
    expect(mine).toMatchObject({ name: 'Aloo Bhujia', unitLabel: '500 g', description: 'Crunchy' });
    expect([await inShop('1'), await inShop('3')]).toEqual(others);
    await as('admin_dev');
    expect(await admin.getProduct(p.productId)).toMatchObject({ unitLabel: '200 g', description: others.find(Boolean)?.description ?? p.description });
  });

  it('shows customers both sizes in this shop only, and goes back to one size', async () => {
    const p = await grow();
    const listed = async (id) => {
      const res = await api.get(`/stores/${id}/products`, { query: { ...at.query, q: 'Aloo Bhujia' } });
      return (res.data ?? res).items;
    };
    const inShop = async (id) => (await listed(id)).map((x) => [x.unitLabel, labels(x.variants)]);
    expect(await inShop(STORE)).toEqual([['200 g', ['200 g', '400 g']]]);
    for (const id of ['1', '3']) for (const [, variants] of await inShop(id)) expect(variants).toEqual([]);
    await shop.deleteProduct(p.sizes[1].id);
    expect((await bhujia())[0]).toMatchObject({ id: p.id, sizes: [] });
    expect(await inShop(STORE)).toEqual([['200 g', []]]);
  });

  it('is one product for the admin, whose edits and blocks cover the added size', async () => {
    const p = await grow();
    await as('admin_dev');
    const list = (await admin.getProducts({ q: 'Aloo Bhujia' })).items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ productId: p.productId, isCustom: false, sizesCount: 2, possibleDuplicate: false });
    const detail = await admin.getProduct(p.productId);
    expect(detail.sizes.map((s) => [s.unitLabel, Boolean(s.storeName)])).toEqual([['200 g', false], ['400 g', true]]);
    expect(detail.stores.find((s) => s.storeId === STORE).sizesCount).toBe(2);
    await admin.updateProduct(p.productId, { name: 'Aloo Bhujia Sev' });
    await admin.setProductBlocked(p.productId, true, 'Wrong label');
    await as('shop_dev');
    expect(await shop.getProduct(p.sizes[1].id)).toMatchObject({ name: 'Aloo Bhujia Sev', isBlocked: true });
  });
});

describe('customer', () => {
  it('sees one entry with its sizes in the store, in search and on the product page', async () => {
    await as('customer_dev');
    for (const list of [await inStore(), await inStore({ sort: 'price_desc' }), await find('/search', { q: 'sona rice gold' })]) {
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ unitLabel: '1 kg', price: 95 }); // in stock first, then the cheapest
      expect(list[0].variants.map((v) => [v.unitLabel, v.price, v.stockStatus])).toEqual([['1 kg', 95, 'in_stock'], ['5 kg', 450, 'in_stock'], ['10 kg', 850, 'out_of_stock']]);
    }
    const five = await stores.getStoreProduct(STORE, rice.sizes[1].productId, DEV_AREA);
    expect(five).toMatchObject({ unitLabel: '5 kg', price: 450 });
    expect(labels(five.variants)).toEqual(['1 kg', '5 kg', '10 kg']);
    const other = (await stores.getStoreProducts(STORE, DEV_AREA, {}, { pageSize: 50 })).items.find((p) => p.id !== rice.id);
    expect(other.variants).toEqual([]);
  });

  it('does not see hidden sizes; with one left it is an ordinary product', async () => {
    const [one, five] = rice.sizes;
    await shop.updateProduct(rice.id, { sizes: [{ id: one.id, isActive: false }] });
    expect(labels((await inStore())[0].variants)).toEqual(['5 kg', '10 kg']);
    await shop.updateProduct(rice.id, { sizes: [{ id: five.id, isActive: false }] });
    expect((await inStore())[0]).toMatchObject({ unitLabel: '10 kg', variants: [] });
  });

  it('buys two sizes as two lines; only those sizes lose stock, and cancelling gives it back', async () => {
    await as('customer_dev');
    const [one, five] = rice.sizes;
    await cart.addItem({ storeId: STORE, productId: one.productId, quantity: 2, fulfilment: 'pickup' }, DEV_AREA);
    const carts = await cart.addItem({ storeId: STORE, productId: five.productId, quantity: 1, fulfilment: 'pickup' }, DEV_AREA);
    expect(carts.shops[0].items.map((i) => [i.unitLabel, i.quantity, i.lineTotal])).toEqual([['1 kg', 2, 190], ['5 kg', 1, 450]]);
    const order = await orderPickup(STORE);
    expect(labels(order.items)).toEqual(['1 kg', '5 kg']);
    const stock = async () => (await stores.getStoreProduct(STORE, one.productId, DEV_AREA)).variants.map((v) => v.availableQuantity);
    expect(await stock()).toEqual([23, 7, 0]);
    await orders.cancelOrder(order.id, 'Changed my mind');
    expect(await stock()).toEqual([25, 8, 0]);
  });
});

describe('admin', () => {
  const rows = async () => (await admin.getProducts({ q: 'Sona Rice Gold' })).items;

  it('sees one product with its sizes; edits, hiding and removing cover them all', async () => {
    await as('admin_dev');
    const [row] = await rows();
    expect(await rows()).toHaveLength(1);
    expect(row).toMatchObject({ productId: rice.productId, sizesCount: 3, storesCount: 1, minPrice: 95, maxPrice: 850, stock: 33 });
    const detail = await admin.getProduct(row.productId);
    expect(labels(detail.sizes)).toEqual(['1 kg', '5 kg', '10 kg']);
    expect(detail.stores).toHaveLength(1);

    const edited = await admin.updateProduct(row.productId, { name: 'Sona Rice Gold Star', unitLabel: '1 kg', mrp: 120 });
    expect(edited.sizes.map((s) => s.mrp)).toEqual([120, 450, 850]);
    expect(await fieldErrors(admin.updateProduct(row.productId, { unitLabel: '5 kg' }))).toHaveProperty('unitLabel');
    expect((await stores.getStoreProduct(STORE, rice.sizes[1].productId, DEV_AREA)).name).toBe('Sona Rice Gold Star');

    await admin.setProductBlocked(row.productId, true, 'Wrong label');
    expect(await inStore()).toEqual([]);
    // A size added while the product is hidden stays hidden too.
    await as('shop_dev');
    await shop.updateProduct(rice.id, { sizes: [{ unitLabel: '2 kg', price: 180, stock: 5 }] });
    expect(await inStore()).toEqual([]);
    await as('admin_dev');
    await admin.setProductBlocked(row.productId, false);
    expect(labels((await inStore())[0].variants)).toEqual(['1 kg', '5 kg', '10 kg', '2 kg']);
    await admin.removeProduct(row.productId, 'Not allowed here');
    expect(await rows()).toEqual([]);
    expect(await inStore()).toEqual([]);
  });
});

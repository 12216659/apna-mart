// F4: catalogue + cart behaviour through the services against the dev mock (draft contract).
import * as auth from '../services/authService';
import * as catalog from '../services/catalogService';
import * as stores from '../services/storeService';
import * as searchService from '../services/searchService';
import * as cart from '../services/cartService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));

const FAR = { latitude: 12.9716, longitude: 77.5946 }; // Bengaluru – no store serves it
const NEAR_STORE4_ONLY = { latitude: 17.4431, longitude: 78.4402 };

// Picks an in-stock product of a store from the API (no hard-coded stock assumptions).
async function inStock(storeId, at = DEV_AREA, skip = []) {
  const items = (await stores.getStoreProducts(storeId, at, { inStock: true }, { pageSize: 50 })).items;
  return items.find((p) => p.availableQuantity >= 3 && !skip.includes(p.productId)).productId;
}

beforeEach(async () => {
  await resetMockDb();
  await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
});

describe('store service range on catalogue endpoints', () => {
  it('home lists only stores whose range covers the point, nearest open first, with no invented ratings/ETAs', async () => {
    const home = await catalog.getHome(DEV_AREA);
    expect(home).toMatchObject({ serviceable: true, message: null });
    expect(home.nearbyStores.length).toBeGreaterThan(0);
    home.nearbyStores.forEach((s) => {
      expect(s.distanceMetres).toBeLessThanOrEqual(s.serviceRadiusMetres);
      expect(s.inServiceArea).toBe(true);
      expect(s.rating).toBeNull();
      expect(s.deliveryEstimate).toBeNull();
    });
    expect(home.nearbyStores[0].isOpen).toBe(true);
  });

  it('returns nothing (and no banners) far from any store', async () => {
    const home = await catalog.getHome(FAR);
    expect(home.nearbyStores).toEqual([]);
    expect(home.banners).toEqual([]);
    expect((await stores.getNearbyStores(FAR)).items).toEqual([]);
    expect(home).toMatchObject({ serviceable: false, message: 'No stores currently serve your selected location. Please try another delivery address.' });
  });

  it('refuses a store whose service range does not cover the selected point', async () => {
    await expect(stores.getStore('st_dev1', NEAR_STORE4_ONLY)).rejects.toMatchObject({ code: 'STORE_OUT_OF_RANGE', status: 403 });
    await expect(stores.getStoreProducts('st_dev1', FAR)).rejects.toMatchObject({ code: 'STORE_OUT_OF_RANGE' });
  });

  it('applies backend filters', async () => {
    const open = (await stores.getNearbyStores(DEV_AREA, { openNow: true })).items;
    expect(open.every((s) => s.isOpen)).toBe(true);
    const pickup = (await stores.getNearbyStores(DEV_AREA, { pickup: true })).items;
    expect(pickup.every((s) => s.pickupAvailable)).toBe(true);
  });
});

describe('store products', () => {
  it('prices and stock are store-specific', async () => {
    const a = (await stores.getStoreProducts('st_dev1', DEV_AREA, {}, { pageSize: 50 })).items;
    const b = (await stores.getStoreProducts('st_dev2', DEV_AREA, {}, { pageSize: 50 })).items;
    const both = a.map((x) => [x, b.find((y) => y.productId === x.productId)]).filter(([, y]) => y);
    expect(both.some(([x, y]) => x.price !== y.price)).toBe(true);
    a.forEach((p) => expect(p.storeId).toBe('st_dev1'));
  });

  it('paginates and filters by category / search', async () => {
    const page1 = await stores.getStoreProducts('st_dev2', DEV_AREA, {}, { page: 1, pageSize: 5 });
    expect(page1).toMatchObject({ page: 1, pageSize: 5, hasMore: true });
    const veg = (await stores.getStoreProducts('st_dev2', DEV_AREA, { categoryId: 'cat_veg' }, { pageSize: 50 })).items;
    expect(veg.every((p) => p.categoryId === 'cat_veg')).toBe(true);
    const milk = (await stores.getStoreProducts('st_dev2', DEV_AREA, { q: 'milk' })).items;
    expect(milk.map((p) => p.productId)).toContain('p_milk');
  });

  it('search finds products only in open stores within range, with sort', async () => {
    const res = await searchService.search({ q: 'rice', type: 'products', sort: 'price_asc' }, DEV_AREA);
    const prices = res.items.map((p) => p.price);
    expect(prices).toEqual([...prices].sort((x, y) => x - y));
    expect(res.items.every((p) => p.storeId !== 'st_dev3')).toBe(true); // st_dev3 is closed
    expect((await searchService.search({ q: 'rice', type: 'products' }, FAR)).items).toEqual([]);
  });
});

describe('cart (one cart per store, server totals)', () => {
  const only = (c) => {
    expect(c.shops).toHaveLength(1);
    return c.shops[0];
  };

  it('adds items and computes totals on the server', async () => {
    const pid = await inStock('st_dev2');
    await cart.addItem({ storeId: 'st_dev2', productId: pid }, DEV_AREA);
    const c = await cart.addItem({ storeId: 'st_dev2', productId: pid, quantity: 2 }, DEV_AREA);
    const shop = only(c);
    expect(shop.store.id).toBe('st_dev2');
    expect(shop.items[0].quantity).toBe(3);
    expect(shop.subtotal).toBe(shop.items[0].price * 3);
    expect(c).toMatchObject({ itemCount: 3, subtotal: shop.subtotal, shopCount: 1 });
  });

  it('keeps the items of each store apart, with their own totals and fulfilment', async () => {
    const a = await inStock('st_dev2');
    const b = await inStock('st_dev1');
    await cart.addItem({ storeId: 'st_dev2', productId: a, quantity: 2, fulfilment: 'delivery' }, DEV_AREA);
    const c = await cart.addItem({ storeId: 'st_dev1', productId: b, fulfilment: 'pickup' }, DEV_AREA);
    expect(c.shops.map((s) => s.store.id)).toEqual(['st_dev2', 'st_dev1']);
    expect(c.shops.map((s) => s.fulfilment)).toEqual(['delivery', 'pickup']);
    expect(c.shops.map((s) => s.items.map((i) => i.productId))).toEqual([[a], [b]]);
    expect(c).toMatchObject({ shopCount: 2, itemCount: 3, subtotal: c.shops[0].subtotal + c.shops[1].subtotal });
    expect(only(await cart.clearStoreCart('st_dev2')).store.id).toBe('st_dev1');
    expect(await cart.clearCart()).toMatchObject({ shops: [], itemCount: 0, subtotal: 0 });
  });

  it('changes the quantity in the right store when both sell the same product', async () => {
    const enough = async (id) => (await stores.getStoreProducts(id, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 3).map((p) => p.productId);
    const first = new Set(await enough('st_dev1'));
    const shared = (await enough('st_dev2')).find((id) => first.has(id));
    await cart.addItem({ storeId: 'st_dev1', productId: shared }, DEV_AREA);
    await cart.addItem({ storeId: 'st_dev2', productId: shared }, DEV_AREA);
    const c = await cart.setItemQuantity('st_dev2', shared, 3);
    expect(Object.fromEntries(c.shops.map((s) => [s.store.id, s.items[0].quantity]))).toEqual({ st_dev1: 1, st_dev2: 3 });
  });

  it('enforces stock / per-order limits and closed stores', async () => {
    const products = (await stores.getStoreProducts('st_dev2', DEV_AREA, { inStock: true }, { pageSize: 50 })).items;
    const p = products.find((x) => x.availableQuantity >= 1);
    await expect(cart.addItem({ storeId: 'st_dev2', productId: p.productId, quantity: 11 }, DEV_AREA)).rejects.toMatchObject({ code: 'QUANTITY_UNAVAILABLE' });
    await expect(cart.addItem({ storeId: 'st_dev3', productId: 'p_sugar' }, DEV_AREA)).rejects.toMatchObject({ code: 'STORE_CLOSED' });
  });

  it('uses the chosen fulfilment when the cart is created, and removes at quantity 0', async () => {
    const pid = await inStock('st_dev1');
    const c = await cart.addItem({ storeId: 'st_dev1', productId: pid, fulfilment: 'pickup' }, DEV_AREA);
    expect(only(c).fulfilment).toBe('pickup');
    expect(await cart.setItemQuantity('st_dev1', pid, 0)).toMatchObject({ shops: [], itemCount: 0 });
  });

  it('rejects a fulfilment the store does not offer', async () => {
    await cart.addItem({ storeId: 'st_dev4', productId: await inStock('st_dev4', NEAR_STORE4_ONLY) }, NEAR_STORE4_ONLY);
    await expect(cart.setFulfilment('st_dev4', 'pickup')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

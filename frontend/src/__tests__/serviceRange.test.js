// Shopkeeper functionality, phase C: per-store service range (dev mock, draft contract).
// Store range requests → admin approval, platform maximum, customer discovery by each store's own
// radius, the no-store message, and backend re-validation at checkout and order placement.
import '../i18n';
import * as auth from '../services/authService';
import * as shop from '../services/shopService';
import * as admin from '../services/adminService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as stores from '../services/storeService';
import * as catalog from '../services/catalogService';
import * as addresses from '../services/addressService';
import * as notifications from '../services/notificationService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { distanceMetres, effectiveRadius, serves } from '../services/devMocks/mockGeo';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { orderPickup, pickupRequest } from '../testing/shopping';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.setTimeout(60000);

const STORE = 'st_dev2'; // Fresh Mart, owned by shop_dev
const FRESH_MART = { latitude: 17.4362, longitude: 78.4501 };
/** A point `m` metres due south of Fresh Mart (away from the other sample stores). */
const south = (m) => ({ latitude: FRESH_MART.latitude - m / 111195, longitude: FRESH_MART.longitude });
const AT_150 = south(150);
const AT_300 = south(300);

const login = (identifier) => auth.login({ identifier, password: DEV_PASSWORD });
const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await login(identifier);
};

/** shop_dev asks for `metres`, admin approves. */
async function setRange(metres) {
  await switchTo('shop_dev');
  const req = await shop.requestServiceRange({ serviceRadiusMetres: metres });
  await switchTo('admin_dev');
  await admin.approveRangeRequest(req.id);
}

/** Customer fills a pickup cart at Fresh Mart (shopping from `at`) above the minimum order. */
async function fillCart(at) {
  const items = (await stores.getStoreProducts(STORE, at, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  let c;
  for (const p of items) {
    c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'pickup' }, at);
    if (c.subtotal >= 250) break;
  }
  return c;
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('geometry', () => {
  it('serves inside the radius including the boundary, and caps it at the platform maximum', () => {
    expect(Math.round(distanceMetres(FRESH_MART, AT_150))).toBe(150);
    expect(Math.round(distanceMetres(FRESH_MART, AT_300))).toBe(300);
    const s = { ...FRESH_MART, serviceRadiusMetres: 200 };
    expect(serves(s, AT_150)).toBe(true);
    expect(serves(s, south(199.9))).toBe(true);
    expect(serves(s, AT_300)).toBe(false);
    expect(effectiveRadius({ serviceRadiusMetres: 3000 }, 1000)).toBe(1000);
    expect(effectiveRadius({ serviceRadiusMetres: 200 }, 1000)).toBe(200);
    expect(effectiveRadius({}, 1000)).toBe(500); // stores from before per-store ranges
  });
});

describe('a 200 m store', () => {
  it('is visible and orderable 150 m away, invisible and refused 300 m away', async () => {
    await setRange(200);
    await switchTo('customer_dev');

    // 150 m: listed on Home, Stores and Search with distance + delivery availability
    const home = await catalog.getHome(AT_150);
    const listed = home.nearbyStores.find((s) => s.id === STORE);
    expect(listed).toMatchObject({ serviceRadiusMetres: 200, inServiceArea: true, distanceMetres: 150, deliveryAvailable: expect.any(Boolean) });
    expect((await stores.getNearbyStores(AT_150, {}, { pageSize: 50 })).items.map((s) => s.id)).toContain(STORE);
    expect(await stores.getStore(STORE, AT_150)).toMatchObject({ id: STORE, serviceRadiusMetres: 200 });
    await expect(fillCart(AT_150)).resolves.toMatchObject({ shops: [{ store: { id: STORE } }] });

    // 300 m: not listed anywhere, direct access refused
    expect((await catalog.getHome(AT_300)).nearbyStores.map((s) => s.id)).not.toContain(STORE);
    expect((await stores.getNearbyStores(AT_300, {}, { pageSize: 50 })).items.map((s) => s.id)).not.toContain(STORE);
    await expect(stores.getStore(STORE, AT_300)).rejects.toMatchObject({ status: 403, code: 'STORE_OUT_OF_RANGE', details: { serviceRadiusMetres: 200, distanceMetres: 300 } });
    const p = (await stores.getStoreProducts(STORE, AT_150, { inStock: true })).items[0];
    await expect(stores.getStoreProduct(STORE, p.productId, AT_300)).rejects.toMatchObject({ code: 'STORE_OUT_OF_RANGE' });
    await expect(cart.addItem({ storeId: STORE, productId: p.productId, quantity: 1, fulfilment: 'pickup' }, AT_300)).rejects.toMatchObject({ code: 'STORE_OUT_OF_RANGE' });
  });

  it('only accepts delivery addresses inside its range', async () => {
    await setRange(200);
    await switchTo('customer_dev');
    const base = { type: 'home', house: 'Flat 1', street: '', area: 'Begumpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', landmark: '' };
    const near = await addresses.createAddress({ ...base, ...AT_150 });
    const far = await addresses.createAddress({ ...base, house: 'Flat 2', type: 'work', ...AT_300 });
    await fillCart(AT_150);
    const preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: far.id, location: AT_150 });
    expect(preview.addresses.find((a) => a.id === near.id)).toMatchObject({ eligible: true, distanceMetres: 150 });
    expect(preview.addresses.find((a) => a.id === far.id)).toMatchObject({ eligible: false, distanceMetres: 300 });
    expect(preview.blockers.map((b) => b.code)).toContain('ADDRESS_OUT_OF_RANGE');
    await expect(orders.placeOrder({ storeId: STORE, fulfilment: 'delivery', addressId: far.id, paymentMethod: 'cod', expectedTotal: preview.total, location: AT_150 }, 'k-far')).rejects.toMatchObject({
      status: 409,
      code: 'ADDRESS_OUT_OF_RANGE',
    });
  });
});

describe('re-validation at checkout and order placement', () => {
  it('blocks an order when the store range shrank after the cart was filled', async () => {
    await switchTo('customer_dev');
    await fillCart(AT_300); // default 500 m range covers 300 m
    let preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'pickup', location: AT_300 });
    expect(preview.canPlace).toBe(true);

    await setRange(200); // the shop now serves only 200 m
    await switchTo('customer_dev');
    preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'pickup', location: AT_300 });
    expect(preview.canPlace).toBe(false);
    expect(preview.blockers[0]).toMatchObject({ code: 'STORE_OUT_OF_RANGE', details: { serviceRadiusMetres: 200 } });
    await expect(orders.placeOrder(pickupRequest(STORE, preview, { location: AT_300 }), 'k-shrunk')).rejects.toMatchObject({
      status: 409,
      code: 'STORE_OUT_OF_RANGE',
    });

    // From inside the new range the same cart can be ordered.
    preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'pickup', location: AT_150 });
    expect(preview.canPlace).toBe(true);
    await expect(orderPickup(STORE, { location: AT_150 })).resolves.toMatchObject({ status: 'placed', payment: { method: 'upi', status: 'paid' } });
  });
});

describe('range change requests', () => {
  it('the shopkeeper can only request; the range changes when an admin approves', async () => {
    await switchTo('shop_dev');
    let s = await shop.getStore();
    expect(s).toMatchObject({ serviceRadiusMetres: 500, effectiveRadiusMetres: 500, maxServiceRadiusMetres: 1000, serviceRangeRequest: null });
    expect(s.serviceRangeOptions.find((o) => o.metres === 2000)).toEqual({ metres: 2000, allowed: false });

    await expect(shop.updateStore({ serviceRadiusMetres: 1000 })).rejects.toMatchObject({ fieldErrors: { serviceRadiusMetres: expect.any(String) } });
    await expect(shop.requestServiceRange({ serviceRadiusMetres: 2000 })).rejects.toMatchObject({ fieldErrors: { serviceRadiusMetres: expect.any(String) } }); // above max
    await expect(shop.requestServiceRange({ serviceRadiusMetres: 500 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' }); // same as now
    await expect(shop.requestServiceRange({ serviceRadiusMetres: 123 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' }); // not an option

    const req = await shop.requestServiceRange({ serviceRadiusMetres: 750, reason: 'New delivery bike' });
    expect(req).toMatchObject({ status: 'pending', fromMetres: 500, requestedMetres: 750 });
    await expect(shop.requestServiceRange({ serviceRadiusMetres: 1000 })).rejects.toMatchObject({ status: 409, code: 'RANGE_REQUEST_PENDING' });
    expect((await shop.getStore()).serviceRadiusMetres).toBe(500); // unchanged until approved

    await switchTo('admin_dev');
    expect((await admin.getDashboard()).pending.rangeRequests).toBe(1);
    const row = (await admin.getRangeRequests({ status: 'pending' })).items[0];
    expect(row).toMatchObject({ id: req.id, store: { id: STORE }, fromMetres: 500, requestedMetres: 750, reason: 'New delivery bike' });
    await admin.approveRangeRequest(req.id);
    await expect(admin.approveRangeRequest(req.id)).rejects.toMatchObject({ code: 'ALREADY_DECIDED' });

    await switchTo('shop_dev');
    s = await shop.getStore();
    expect(s).toMatchObject({ serviceRadiusMetres: 750, effectiveRadiusMetres: 750, serviceRangeRequest: { status: 'approved' } });
    expect((await notifications.getNotifications()).items[0]).toMatchObject({ type: 'range_request_approved' });
  });

  it('a rejection keeps the range and tells the shopkeeper why; a pending request can be cancelled', async () => {
    await switchTo('shop_dev');
    const req = await shop.requestServiceRange({ serviceRadiusMetres: 1000 });
    await switchTo('admin_dev');
    await expect(admin.rejectRangeRequest(req.id, '')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await admin.rejectRangeRequest(req.id, 'Too far for pickup-only stores');
    await switchTo('shop_dev');
    expect(await shop.getStore()).toMatchObject({ serviceRadiusMetres: 500, serviceRangeRequest: { status: 'rejected', decisionReason: 'Too far for pickup-only stores' } });
    expect((await notifications.getNotifications()).items[0]).toMatchObject({ type: 'range_request_rejected' });

    await shop.requestServiceRange({ serviceRadiusMetres: 300 });
    await shop.cancelServiceRangeRequest();
    expect((await shop.getStore()).serviceRangeRequest).toMatchObject({ status: 'cancelled' });
    await expect(shop.cancelServiceRangeRequest()).rejects.toMatchObject({ status: 404 });
  });

  it('only admins decide, and never above the platform maximum', async () => {
    await switchTo('shop_dev');
    const req = await shop.requestServiceRange({ serviceRadiusMetres: 1000 });
    await expect(admin.approveRangeRequest(req.id)).rejects.toMatchObject({ status: 403 }); // shopkeeper can't approve own request
    await switchTo('admin_dev');
    await admin.updateSettings({ maxServiceRadiusMetres: 750 });
    await expect(admin.approveRangeRequest(req.id)).rejects.toMatchObject({ status: 409, code: 'ABOVE_MAX_RANGE' });
  });
});

describe('platform maximum', () => {
  it('lowering the maximum shrinks larger stores immediately for customers', async () => {
    await switchTo('customer_dev');
    const before = (await stores.getNearbyStores(DEV_AREA, {}, { pageSize: 50 })).items;
    const farthest = before.reduce((a, b) => (b.distanceMetres > a.distanceMetres ? b : a));
    expect(farthest.distanceMetres).toBeGreaterThan(300);

    await switchTo('admin_dev');
    await expect(admin.updateSettings({ maxServiceRadiusMetres: 250 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' }); // not an option
    await admin.updateSettings({ maxServiceRadiusMetres: 300 });
    expect((await admin.getStore(STORE)).effectiveRadiusMetres).toBe(300);

    await switchTo('customer_dev');
    const after = (await stores.getNearbyStores(DEV_AREA, {}, { pageSize: 50 })).items;
    expect(after.every((s) => s.distanceMetres <= 300 && s.serviceRadiusMetres === 300)).toBe(true);
    expect(after.map((s) => s.id)).not.toContain(farthest.id);
    await expect(stores.getStore(farthest.id, DEV_AREA)).rejects.toMatchObject({ code: 'STORE_OUT_OF_RANGE' });

    await switchTo('shop_dev');
    expect(await shop.getStore()).toMatchObject({ serviceRadiusMetres: 500, effectiveRadiusMetres: 300, maxServiceRadiusMetres: 300 });
  });

  it('shows the no-store message where no store reaches', async () => {
    const far = { latitude: 12.9716, longitude: 77.5946 };
    const msg = 'No stores currently serve your selected location. Please try another delivery address.';
    expect(await catalog.getHome(far)).toMatchObject({ nearbyStores: [], serviceable: false, message: msg });
    expect(await addresses.checkServiceability(far)).toMatchObject({ serviceable: false, storeCount: 0, message: msg });
  });
});

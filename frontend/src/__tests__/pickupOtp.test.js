// Store pickup OTP workflow end to end through the real service layer → apiClient → dev backend:
// customer chooses STORE PICKUP and places → backend issues a pickup OTP (customer only) → shop
// accepts / prepares / READY FOR PICKUP → shop verifies the customer's OTP → CONFIRM COLLECTION →
// COLLECTED on both panels. Plus every failure case: wrong / expired / reused / other order's OTP,
// another shop, a delivery order, repeated collection, network failure – and the pickup OTP stays
// fully separate from the delivery OTP.
import '../i18n';
import { t } from 'i18next';
import * as auth from '../services/authService';
import * as addresses from '../services/addressService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as shop from '../services/shopService';
import * as stores from '../services/storeService';
import { load, resetMockDb, save } from '../services/devMocks/mockAuth';
import { OTP_TTL_MS } from '../services/devMocks/mockDeliveryOtp';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { shownStatus, statusLabel } from '../components/order/StatusBadge';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));

let mockOffline = false;
jest.mock('../services/devMocks', () => {
  const real = jest.requireActual('../services/devMocks');
  return { __esModule: true, default: (...args) => (mockOffline ? Promise.reject(new TypeError('Network request failed')) : real.default(...args)) };
});
jest.setTimeout(120000);

const STORE = 'st_dev2'; // owned by shop_dev

const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier, password: DEV_PASSWORD });
};

let logSpy;
const codes = (kind) =>
  logSpy.mock.calls
    .map((c) => String(c[0]))
    .filter((s) => s.includes(`${kind} code`))
    .map((s) => s.match(/(\d{4})\s*$/)[1]);
const lastPickupCode = () => codes('pickup').at(-1);

async function fillCart(fulfilment) {
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  for (const p of items) {
    const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
}

async function placePickupOrder() {
  await switchTo('customer_dev');
  await fillCart('pickup');
  const preview = await orders.getCheckoutPreview({ fulfilment: 'pickup' });
  return orders.placeOrder({ fulfilment: 'pickup', paymentMethod: 'cod', expectedTotal: preview.total }, `k-${Math.random()}`);
}

async function shopMarksReady(orderId) {
  await switchTo('shop_dev');
  let o;
  for (const a of ['accept', 'start_preparing', 'mark_ready']) o = await shop.orderAction(orderId, a);
  return o;
}

async function readyPickup() {
  const order = await placePickupOrder();
  const otp = lastPickupCode();
  await shopMarksReady(order.id);
  return { order, otp };
}

/** What each panel shows right now, in its own words. */
async function panels(orderId) {
  await switchTo('customer_dev');
  const c = await orders.getOrder(orderId);
  await switchTo('shop_dev');
  const s = await shop.getOrder(orderId);
  return { customer: statusLabel(t, shownStatus(c.status, Boolean(c.pickupVerifiedAt))), shop: statusLabel(t, shownStatus(s.status, s.pickupOtp?.verified), 'shop') };
}

const shopStatus = async (orderId) => {
  await switchTo('shop_dev');
  return (await shop.getOrder(orderId)).status;
};

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
  mockOffline = false;
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => logSpy.mockRestore());

describe('store pickup: order → READY FOR PICKUP → shop verifies OTP → COLLECTED', () => {
  it('runs the whole pickup lifecycle with both panels in step and the OTP only on the customer side', async () => {
    // 1–3. Customer chooses STORE PICKUP and places the order: the backend issues a pickup OTP.
    const order = await placePickupOrder();
    expect(order.fulfilment).toBe('pickup');
    const otp = lastPickupCode();
    expect(otp).toMatch(/^\d{4}$/);
    expect(codes('delivery')).toEqual([]); // no delivery OTP for a pickup order

    // 4. Customer sees it.
    expect(await orders.getPickupOtp(order.id)).toMatchObject({ code: otp, expired: false, attemptsLeft: 5, verified: false });
    await expect(orders.getDeliveryOtp(order.id)).rejects.toMatchObject({ code: 'OTP_NOT_AVAILABLE' });
    expect(await panels(order.id)).toEqual({ customer: 'Order placed', shop: 'New order' });

    // Shop accepts and prepares; the shop's API never carries the code.
    await switchTo('shop_dev');
    await shop.orderAction(order.id, 'accept');
    expect(await panels(order.id)).toEqual({ customer: 'Accepted', shop: 'Accepted' });
    await switchTo('shop_dev');
    await shop.orderAction(order.id, 'start_preparing');
    expect(await panels(order.id)).toEqual({ customer: 'Preparing', shop: 'Preparing' });

    // 5. READY FOR PICKUP: nothing to do but verify the customer's OTP ("collected" is locked).
    await switchTo('shop_dev');
    const ready = await shop.orderAction(order.id, 'mark_ready');
    expect(ready.status).toBe('ready_for_pickup');
    expect(ready.allowedActions).toEqual([]);
    expect(ready.pickupOtp).toMatchObject({ required: true, verified: false, attemptsLeft: 5, expired: false, locked: false });
    expect(JSON.stringify(ready)).not.toContain(`"${otp}"`);
    expect(JSON.stringify(ready)).not.toMatch(/hash|salt|sealed/);
    expect(await panels(order.id)).toEqual({ customer: 'Ready for pickup', shop: 'Ready for pickup' });
    await switchTo('shop_dev');
    const list = await shop.getOrders({ status: 'active' });
    expect(JSON.stringify(list)).not.toContain(`"${otp}"`);

    // 6–8. Customer reads the OTP out; shop types it; backend verifies.
    const verified = await shop.verifyPickupOtp(order.id, otp);
    expect(verified.status).toBe('ready_for_pickup');
    expect(verified.pickupOtp).toMatchObject({ verified: true, verifiedAt: expect.any(String), verifiedByName: 'Dev Shopkeeper' });
    expect(verified.allowedActions).toEqual(['mark_collected']);
    expect(await panels(order.id)).toEqual({ customer: 'Pickup verified', shop: 'Pickup verified' });
    await switchTo('customer_dev');
    expect(await orders.getPickupOtp(order.id)).toMatchObject({ code: null, verified: true });

    // 9–10. Shop confirms collection → COLLECTED everywhere.
    await switchTo('shop_dev');
    const done = await shop.orderAction(order.id, 'mark_collected');
    expect(done.status).toBe('collected');
    expect(await panels(order.id)).toEqual({ customer: 'Collected', shop: 'Collected' });

    const db = await load();
    const saved = db.orders.find((o) => o.id === order.id);
    const shopUser = db.users.find((u) => u.username === 'shop_dev');
    expect(saved).toMatchObject({ pickupVerifiedAt: expect.any(String), pickupVerifiedBy: shopUser.id, completedAt: expect.any(String) });
    expect(saved.statusHistory.map((h) => h.status)).toEqual(['placed', 'confirmed', 'preparing', 'ready_for_pickup', 'collected']);
    expect(db.pickupOtps[order.id]).toMatchObject({ verifiedAt: expect.any(String), verifiedBy: shopUser.id, sealed: null });
    expect(db.pickupOtps[order.id].hash).not.toContain(otp);
    expect(db.deliveryOtps?.[order.id]).toBeUndefined();

    // The customer never sees who verified (internal id), only that it was verified.
    await switchTo('customer_dev');
    const mine = await orders.getOrder(order.id);
    expect(mine.pickupVerifiedAt).toEqual(expect.any(String));
    expect(mine.pickupVerifiedBy).toBeUndefined();
  });
});

describe('pickup verification failures never mark the order collected', () => {
  it('incorrect OTP: "Incorrect pickup OTP. Please try again." and the order stays ready', async () => {
    const { order, otp } = await readyPickup();
    const wrong = otp === '1234' ? '4321' : '1234';
    await expect(shop.verifyPickupOtp(order.id, wrong)).rejects.toMatchObject({ status: 400, code: 'OTP_INVALID', message: 'Incorrect pickup OTP. Please try again.', details: { attemptsLeft: 4 } });
    await expect(shop.verifyPickupOtp(order.id, '12')).rejects.toMatchObject({ code: 'OTP_INVALID', details: { attemptsLeft: 3 } });
    expect(t('shop.pickupOtp.wrong', { count: 3 })).toBe('Incorrect pickup OTP. Please try again. 3 tries left.');
    expect(await shopStatus(order.id)).toBe('ready_for_pickup');
    await switchTo('shop_dev');
    expect((await shop.getOrder(order.id)).pickupOtp).toMatchObject({ verified: false, attemptsLeft: 3 });
    await switchTo('customer_dev');
    expect(await orders.getPickupOtp(order.id)).toMatchObject({ code: otp, attemptsLeft: 3 });
  });

  it('the shop cannot mark collected without a verified OTP (direct status change is refused)', async () => {
    const { order } = await readyPickup();
    await expect(shop.orderAction(order.id, 'mark_collected')).rejects.toMatchObject({ status: 409, code: 'INVALID_TRANSITION' });
    // Even skipping the allowedActions check, the backend still demands the OTP.
    const db = await load();
    const o = db.orders.find((x) => x.id === order.id);
    expect(o.pickupVerifiedAt).toBeUndefined();
    expect(await shopStatus(order.id)).toBe('ready_for_pickup');
  });

  it('verification is refused before the order is ready for pickup', async () => {
    const order = await placePickupOrder();
    const otp = lastPickupCode();
    await switchTo('shop_dev');
    await shop.orderAction(order.id, 'accept');
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ status: 409, code: 'NOT_READY' });
    expect(await shopStatus(order.id)).toBe('confirmed');
    const db = await load();
    expect(db.pickupOtps[order.id].attempts).toBe(0);
  });

  it('five wrong tries lock it; the customer gets a new OTP that then works', async () => {
    const { order, otp } = await readyPickup();
    const wrong = otp === '1111' ? '2222' : '1111';
    for (let i = 0; i < 4; i += 1) await expect(shop.verifyPickupOtp(order.id, wrong)).rejects.toMatchObject({ code: 'OTP_INVALID' });
    await expect(shop.verifyPickupOtp(order.id, wrong)).rejects.toMatchObject({ status: 429, code: 'OTP_ATTEMPTS_EXCEEDED' });
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ code: 'OTP_ATTEMPTS_EXCEEDED' });
    expect(await shopStatus(order.id)).toBe('ready_for_pickup');

    await switchTo('customer_dev');
    expect(await orders.getPickupOtp(order.id)).toMatchObject({ code: null, locked: true });
    const db = await load();
    db.pickupOtps[order.id].createdAt = new Date(Date.now() - 120000).toISOString(); // past the cool-down
    await save();
    const fresh = await orders.regeneratePickupOtp(order.id);
    expect(fresh).toMatchObject({ code: lastPickupCode(), attemptsLeft: 5, locked: false });
    await switchTo('shop_dev');
    expect((await shop.verifyPickupOtp(order.id, fresh.code)).pickupOtp.verified).toBe(true);
  });

  it('expired OTP is refused without using an attempt; regeneration is rate-limited', async () => {
    const { order, otp } = await readyPickup();
    const db = await load();
    db.pickupOtps[order.id].expiresAt = new Date(Date.now() - 1000).toISOString();
    db.pickupOtps[order.id].createdAt = new Date(Date.now() - OTP_TTL_MS).toISOString();
    await save();
    await switchTo('shop_dev');
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ status: 410, code: 'OTP_EXPIRED' });
    expect((await shop.getOrder(order.id)).pickupOtp).toMatchObject({ expired: true, attemptsLeft: 5, verified: false });
    expect(await shopStatus(order.id)).toBe('ready_for_pickup');

    await switchTo('customer_dev');
    expect(await orders.getPickupOtp(order.id)).toMatchObject({ code: null, expired: true, canRegenerate: true });
    const fresh = await orders.regeneratePickupOtp(order.id);
    expect(fresh).toMatchObject({ code: lastPickupCode(), expired: false });
    await expect(orders.regeneratePickupOtp(order.id)).rejects.toMatchObject({ status: 429, code: 'OTP_REGEN_TOO_SOON' });

    await switchTo('shop_dev');
    if (fresh.code !== otp) await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ code: 'OTP_INVALID' }); // old code is dead
    expect((await shop.verifyPickupOtp(order.id, fresh.code)).pickupOtp.verified).toBe(true);
  });

  it('a used OTP cannot be reused, and repeated collection requests change nothing', async () => {
    const { order, otp } = await readyPickup();
    await switchTo('shop_dev');
    await shop.verifyPickupOtp(order.id, otp);
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ status: 409, code: 'OTP_ALREADY_USED' });
    await shop.orderAction(order.id, 'mark_collected');
    await expect(shop.orderAction(order.id, 'mark_collected')).rejects.toMatchObject({ status: 409, code: 'INVALID_TRANSITION' });
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ status: 409 });
    const db = await load();
    expect(db.orders.find((o) => o.id === order.id).statusHistory.filter((h) => h.status === 'collected')).toHaveLength(1);
  });

  it('two simultaneous correct submissions verify exactly once', async () => {
    const { order, otp } = await readyPickup();
    await switchTo('shop_dev');
    const results = await Promise.allSettled([shop.verifyPickupOtp(order.id, otp), shop.verifyPickupOtp(order.id, otp)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const results2 = await Promise.allSettled([shop.orderAction(order.id, 'mark_collected'), shop.orderAction(order.id, 'mark_collected')]);
    expect(results2.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it("another order's pickup OTP does not work", async () => {
    const first = await readyPickup();
    const second = await placePickupOrder();
    const secondOtp = lastPickupCode();
    await switchTo('shop_dev');
    if (secondOtp !== first.otp) await expect(shop.verifyPickupOtp(first.order.id, secondOtp)).rejects.toMatchObject({ code: 'OTP_INVALID' });
    expect(await shopStatus(first.order.id)).toBe('ready_for_pickup');
    await switchTo('customer_dev');
    expect((await orders.getOrder(second.id)).status).toBe('placed');
  });

  it('only the shop that owns the order can verify; customers, partners and other shops cannot', async () => {
    const { order, otp } = await readyPickup();
    // Another store's owner: move shop_dev's store to a different owner for this test.
    const db = await load();
    const other = db.users.find((u) => u.username === 'shop_dev');
    const realStore = other.storeId;
    other.storeId = 'st_dev1';
    await save();
    await switchTo('shop_dev');
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ status: 404 });
    const db2 = await load();
    db2.users.find((u) => u.username === 'shop_dev').storeId = realStore;
    await save();

    await switchTo('customer_dev');
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ status: 403 });
    await switchTo('rider_dev');
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ status: 403 });
    expect(await shopStatus(order.id)).toBe('ready_for_pickup');
    const db3 = await load();
    expect(db3.pickupOtps[order.id].attempts).toBe(0);
  });

  it('network failure leaves the order and attempts untouched', async () => {
    const { order, otp } = await readyPickup();
    await switchTo('shop_dev');
    mockOffline = true;
    await expect(shop.verifyPickupOtp(order.id, otp)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    mockOffline = false;
    expect((await shop.getOrder(order.id)).pickupOtp).toMatchObject({ verified: false, attemptsLeft: 5 });
    expect((await shop.verifyPickupOtp(order.id, otp)).pickupOtp.verified).toBe(true);
  });
});

describe('pickup OTP and delivery OTP stay separate', () => {
  it('a delivery order has no pickup OTP and cannot be "pickup-verified" by the shop', async () => {
    await switchTo('customer_dev');
    const addr = await addresses.createAddress({
      type: 'home',
      house: 'Flat 2',
      area: 'Ameerpet',
      city: 'Hyderabad',
      state: 'Telangana',
      postalCode: '500016',
      latitude: 17.4365,
      longitude: 78.4498,
    });
    await fillCart('delivery');
    const preview = await orders.getCheckoutPreview({ fulfilment: 'delivery', addressId: addr.id });
    const order = await orders.placeOrder({ fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'cod', expectedTotal: preview.total }, 'k-del');
    const deliveryOtp = codes('delivery').at(-1);
    expect(codes('pickup')).toEqual([]);
    await expect(orders.getPickupOtp(order.id)).rejects.toMatchObject({ code: 'NOT_PICKUP_ORDER' });
    await expect(orders.regeneratePickupOtp(order.id)).rejects.toMatchObject({ code: 'NOT_PICKUP_ORDER' });

    const ready = await shopMarksReady(order.id);
    expect(ready.pickupOtp).toBeNull();
    await expect(shop.verifyPickupOtp(order.id, deliveryOtp)).rejects.toMatchObject({ status: 409, code: 'NOT_PICKUP_ORDER' });
    await expect(shop.orderAction(order.id, 'mark_collected')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    const db = await load();
    expect(db.deliveryOtps[order.id]).toMatchObject({ attempts: 0, verifiedAt: null });
    expect(db.pickupOtps?.[order.id]).toBeUndefined();
  });

  it("a pickup order's OTP is not a delivery OTP", async () => {
    const { order } = await readyPickup();
    await switchTo('customer_dev');
    await expect(orders.getDeliveryOtp(order.id)).rejects.toMatchObject({ code: 'OTP_NOT_AVAILABLE' });
    const db = await load();
    expect(db.deliveryOtps?.[order.id]).toBeUndefined();
    expect(db.pickupOtps[order.id]).toBeDefined();
  });
});

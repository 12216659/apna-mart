// Delivery OTP workflow end to end through the real service layer → apiClient → dev backend:
// customer places → shop accepts / prepares / marks ready → partner accepts → COLLECT ORDER →
// partner verifies the customer's OTP → DELIVERED, with the three panels agreeing at every step,
// plus every failure case (wrong / expired / reused / other order's OTP, wrong partner, repeats,
// network failure). The OTP must never leave the backend except to the customer.
import '../i18n';
import { t } from 'i18next';
import * as auth from '../services/authService';
import * as addresses from '../services/addressService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as shop from '../services/shopService';
import * as rider from '../services/deliveryService';
import * as stores from '../services/storeService';
import { load, resetMockDb, save } from '../services/devMocks/mockAuth';
import { OTP_TTL_MS } from '../services/devMocks/mockDeliveryOtp';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { statusLabel } from '../components/order/StatusBadge';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));

// Lets a test cut the "network" for one call: the request never reaches the backend.
let mockOffline = false;
jest.mock('../services/devMocks', () => {
  const real = jest.requireActual('../services/devMocks');
  return { __esModule: true, default: (...args) => (mockOffline ? Promise.reject(new TypeError('Network request failed')) : real.default(...args)) };
});
jest.setTimeout(120000);

const STORE = 'st_dev2';
const NEAR_STORE = { latitude: 17.4365, longitude: 78.4498 };

const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier, password: DEV_PASSWORD });
};

/** Every OTP the dev backend issues is echoed to the dev console; collect them in order. */
let logSpy;
const issued = () => logSpy.mock.calls.map((c) => String(c[0])).filter((s) => s.includes('delivery code')).map((s) => s.match(/(\d{4})\s*$/)[1]);
const lastCode = () => issued().at(-1);

async function placeOrder() {
  await switchTo('customer_dev');
  const addr = await addresses.createAddress({ type: 'home', house: 'Flat 2', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', ...NEAR_STORE });
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  for (const p of items) {
    const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'delivery' }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
  const preview = await orders.getCheckoutPreview({ fulfilment: 'delivery', addressId: addr.id });
  return orders.placeOrder({ fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'cod', instructions: 'Ring twice', expectedTotal: preview.total }, `k-${Math.random()}`);
}

async function shopMarksReady(orderId) {
  await switchTo('shop_dev');
  for (const a of ['accept', 'start_preparing', 'mark_ready']) await shop.orderAction(orderId, a);
}

async function partnerCollects(orderId, who = 'rider_dev') {
  await switchTo(who);
  await rider.setOnline(true);
  await rider.sendLocation({ ...DEV_AREA, accuracy: 10 });
  await rider.acceptOffer(orderId);
  return rider.confirmPickup(orderId);
}

/** What each panel shows right now, in its own words. */
async function panels(orderId) {
  await switchTo('customer_dev');
  const customer = (await orders.getOrder(orderId)).status;
  await switchTo('shop_dev');
  const shopStatus = (await shop.getOrder(orderId)).status;
  return { customer: statusLabel(t, customer), shop: statusLabel(t, shopStatus, 'shop') };
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
  mockOffline = false;
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => logSpy.mockRestore());

describe('order → collection → OTP → delivered', () => {
  it('runs the whole lifecycle with all three panels in step and the OTP only on the customer side', async () => {
    // 1. Customer places the order: the backend creates the OTP straight away.
    const order = await placeOrder();
    const otp = lastCode();
    expect(otp).toMatch(/^\d{4}$/);
    expect(await orders.getDeliveryOtp(order.id)).toMatchObject({ code: otp, expired: false, attemptsLeft: 5 });
    expect(await panels(order.id)).toEqual({ customer: 'Order placed', shop: 'New order' });

    // 2–4. Shop accepts, prepares, marks ready.
    await switchTo('shop_dev');
    await shop.orderAction(order.id, 'accept');
    expect(await panels(order.id)).toEqual({ customer: 'Accepted', shop: 'Accepted' });
    await switchTo('shop_dev');
    await shop.orderAction(order.id, 'start_preparing');
    expect(await panels(order.id)).toEqual({ customer: 'Preparing', shop: 'Preparing' });
    await switchTo('shop_dev');
    const ready = await shop.orderAction(order.id, 'mark_ready');
    expect(ready.allowedActions).toEqual([]); // the shop can never deliver or "collect" a delivery order
    expect(JSON.stringify(ready)).not.toContain(`"${otp}"`);
    expect(await panels(order.id)).toMatchObject({ shop: 'Ready for pickup' });

    // 5. Partner sees the pickup, accepts it.
    await switchTo('rider_dev');
    await rider.setOnline(true);
    await rider.sendLocation({ ...DEV_AREA, accuracy: 10 });
    const offers = await rider.getOffers();
    expect(offers.items.map((o) => o.orderId)).toContain(order.id);
    expect(JSON.stringify(offers)).not.toContain(`"${otp}"`);
    const accepted = await rider.acceptOffer(order.id);
    expect(accepted).toMatchObject({ step: 'to_store', allowedActions: ['pickup', 'release'], otpAttemptsLeft: 5 });
    expect(JSON.stringify(accepted)).not.toContain(`"${otp}"`);

    // 6–7. COLLECT ORDER → shop sees "Collected", customer "Out for delivery" / collected.
    const collected = await rider.confirmPickup(order.id);
    expect(collected).toMatchObject({ step: 'to_customer', allowedActions: ['deliver'], collectedAt: expect.any(String) });
    expect(await panels(order.id)).toEqual({ customer: 'Out for delivery', shop: 'Collected' });
    await switchTo('shop_dev');
    const shopView = await shop.getOrder(order.id);
    expect(shopView.statusHistory.map((h) => h.status)).toEqual(['placed', 'confirmed', 'preparing', 'ready', 'assigned', 'picked_up', 'out_for_delivery']);
    expect(shopView.delivery).toMatchObject({ partnerName: 'Dev Rider', pickedUpAt: expect.any(String) });
    expect(JSON.stringify(shopView)).not.toContain(`"${otp}"`);

    // 8. Customer still sees the same OTP.
    await switchTo('customer_dev');
    expect((await orders.getDeliveryOtp(order.id)).code).toBe(otp);

    // 10–12. Partner types it, backend verifies, everyone sees DELIVERED.
    await switchTo('rider_dev');
    const done = await rider.deliver(order.id, otp);
    expect(done).toMatchObject({ status: 'delivered', step: 'delivered', deliveredAt: expect.any(String) });
    expect(await panels(order.id)).toEqual({ customer: 'Delivered', shop: 'Delivered' });
    const db = await load();
    const saved = db.orders.find((o) => o.id === order.id);
    expect(saved.delivery).toMatchObject({ otpVerifiedAt: expect.any(String), deliveredBy: db.users.find((u) => u.username === 'rider_dev').id });
    expect(db.deliveryOtps[order.id]).toMatchObject({ verifiedAt: expect.any(String), sealed: null });
    expect(db.deliveryOtps[order.id].hash).not.toContain(otp);
    await switchTo('customer_dev');
    await expect(orders.getDeliveryOtp(order.id)).rejects.toMatchObject({ code: 'OTP_NOT_AVAILABLE' });
  });

  it('a pickup order never gets a delivery OTP', async () => {
    await switchTo('customer_dev');
    const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
    for (const p of items) {
      const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment: 'pickup' }, DEV_AREA);
      if (c.subtotal >= 250) break;
    }
    const preview = await orders.getCheckoutPreview({ fulfilment: 'pickup' });
    const order = await orders.placeOrder({ fulfilment: 'pickup', paymentMethod: 'cod', expectedTotal: preview.total }, 'k-pickup');
    expect(issued()).toEqual([]);
    await expect(orders.getDeliveryOtp(order.id)).rejects.toMatchObject({ code: 'OTP_NOT_AVAILABLE' });
  });
});

describe('verification failures never deliver the order', () => {
  async function outForDelivery() {
    const order = await placeOrder();
    const otp = lastCode();
    await shopMarksReady(order.id);
    await partnerCollects(order.id);
    return { order, otp };
  }
  const statusNow = async (orderId) => (await rider.getAssignment(orderId)).status;

  it('incorrect OTP', async () => {
    const { order, otp } = await outForDelivery();
    const wrong = otp === '1234' ? '4321' : '1234';
    await expect(rider.deliver(order.id, wrong)).rejects.toMatchObject({ status: 400, code: 'OTP_INVALID', message: 'Incorrect OTP. Please try again.', details: { attemptsLeft: 4 } });
    expect(await statusNow(order.id)).toBe('out_for_delivery');
    await expect(rider.deliver(order.id, '12')).rejects.toMatchObject({ code: 'OTP_INVALID', details: { attemptsLeft: 3 } });
    await switchTo('customer_dev');
    expect(await orders.getDeliveryOtp(order.id)).toMatchObject({ code: otp, attemptsLeft: 3 });
  });

  it('five wrong tries lock the OTP; even the right one is then refused', async () => {
    const { order, otp } = await outForDelivery();
    const wrong = otp === '1111' ? '2222' : '1111';
    for (let i = 0; i < 4; i += 1) await expect(rider.deliver(order.id, wrong)).rejects.toMatchObject({ code: 'OTP_INVALID' });
    await expect(rider.deliver(order.id, wrong)).rejects.toMatchObject({ status: 429, code: 'OTP_ATTEMPTS_EXCEEDED' });
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ code: 'OTP_ATTEMPTS_EXCEEDED' });
    expect(await statusNow(order.id)).toBe('out_for_delivery');
    await switchTo('customer_dev');
    expect(await orders.getDeliveryOtp(order.id)).toMatchObject({ code: null, locked: true });
  });

  it('expired OTP is refused without using an attempt; the customer can get a new one (rate-limited)', async () => {
    const { order, otp } = await outForDelivery();
    const db = await load();
    const past = new Date(Date.now() - 1000).toISOString();
    db.deliveryOtps[order.id].expiresAt = past;
    db.deliveryOtps[order.id].createdAt = new Date(Date.now() - OTP_TTL_MS).toISOString();
    await save();
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ status: 410, code: 'OTP_EXPIRED' });
    expect(await statusNow(order.id)).toBe('out_for_delivery');

    await switchTo('customer_dev');
    expect(await orders.getDeliveryOtp(order.id)).toMatchObject({ code: null, expired: true, attemptsLeft: 5, canRegenerate: true });
    const fresh = await orders.regenerateDeliveryOtp(order.id);
    expect(fresh).toMatchObject({ code: lastCode(), expired: false, attemptsLeft: 5 });
    await expect(orders.regenerateDeliveryOtp(order.id)).rejects.toMatchObject({ status: 429, code: 'OTP_REGEN_TOO_SOON' });

    await switchTo('rider_dev');
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ code: expect.stringMatching(/OTP_INVALID/) }); // old code is dead
    expect(await rider.deliver(order.id, fresh.code)).toMatchObject({ status: 'delivered' });
  });

  it('a used OTP cannot be used again, and repeated delivery requests change nothing', async () => {
    const { order, otp } = await outForDelivery();
    expect(await rider.deliver(order.id, otp)).toMatchObject({ status: 'delivered' });
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ status: 409, code: 'INVALID_TRANSITION' });
    const db = await load();
    expect(db.orders.find((o) => o.id === order.id).statusHistory.filter((h) => h.status === 'delivered')).toHaveLength(1);
  });

  it('two simultaneous correct submissions deliver exactly once', async () => {
    const { order, otp } = await outForDelivery();
    const results = await Promise.allSettled([rider.deliver(order.id, otp), rider.deliver(order.id, otp)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const db = await load();
    expect(db.orders.find((o) => o.id === order.id).statusHistory.filter((h) => h.status === 'delivered')).toHaveLength(1);
  });

  it("another order's OTP does not work", async () => {
    const first = await placeOrder();
    const firstOtp = lastCode();
    const second = await placeOrder();
    const secondOtp = lastCode();
    expect(secondOtp).toBeDefined();
    await shopMarksReady(first.id);
    await partnerCollects(first.id);
    if (secondOtp !== firstOtp) {
      await expect(rider.deliver(first.id, secondOtp)).rejects.toMatchObject({ code: 'OTP_INVALID' });
    }
    expect(await statusNow(first.id)).toBe('out_for_delivery');
    await switchTo('customer_dev');
    expect((await orders.getOrder(second.id)).status).toBe('placed');
  });

  it('only the assigned partner can collect or verify; shops and customers cannot', async () => {
    const { order, otp } = await outForDelivery();
    // A second approved partner (the pending seed partner, approved for this test).
    const db = await load();
    db.users.find((u) => u.username === 'rider_pending').approvalStatus = 'approved';
    await save();
    await switchTo('rider_pending');
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ status: 404 });
    await expect(rider.confirmPickup(order.id)).rejects.toMatchObject({ status: 404 });
    await switchTo('shop_dev');
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ status: 403 });
    await expect(shop.orderAction(order.id, 'mark_collected')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await switchTo('customer_dev');
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ status: 403 });
    await switchTo('rider_dev');
    expect(await statusNow(order.id)).toBe('out_for_delivery');
  });

  it('collection: only after "ready", and a repeated COLLECT ORDER is refused', async () => {
    const order = await placeOrder();
    await shopMarksReady(order.id);
    await partnerCollects(order.id);
    await expect(rider.confirmPickup(order.id)).rejects.toMatchObject({ status: 409, code: 'INVALID_TRANSITION' });
    await expect(rider.deliver(order.id, '')).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });

  it('network failure during verification leaves the order and attempts untouched', async () => {
    const { order, otp } = await outForDelivery();
    mockOffline = true;
    await expect(rider.deliver(order.id, otp)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    mockOffline = false;
    expect(await rider.getAssignment(order.id)).toMatchObject({ status: 'out_for_delivery', otpAttemptsLeft: 5 });
    expect(await rider.deliver(order.id, otp)).toMatchObject({ status: 'delivered' });
  });
});

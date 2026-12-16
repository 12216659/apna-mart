// The shopping workflow end to end on the dev backend: separate orders per shop, pickup slots, online
// payment (verified before the shop hears about it), arrival, progress steps and reorder.
import * as auth from '../services/authService';
import * as addresses from '../services/addressService';
import * as cart from '../services/cartService';
import * as orders from '../services/orderService';
import * as shop from '../services/shopService';
import * as rider from '../services/deliveryService';
import * as stores from '../services/storeService';
import { getNotifications } from '../services/notificationService';
import { progressStages } from '../hooks/useOrders';
import { load, resetMockDb, save } from '../services/devMocks/mockAuth';
import { estimateTravel, pickupSlots } from '../services/devMocks/mockPickup';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { orderPickup, pickupRequest } from '../testing/shopping';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.setTimeout(120000);

const STORE = 'st_dev2';
const OTHER = 'st_dev1';
const NEAR_STORE = { latitude: 17.4365, longitude: 78.4498 };
const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier, password: DEV_PASSWORD });
};
const shopOf = (c, id) => c.shops.find((s) => s.store.id === id);

async function fill(fulfilment = 'pickup') {
  const items = (await stores.getStoreProducts(STORE, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 6);
  for (const p of items) {
    const c = await cart.addItem({ storeId: STORE, productId: p.productId, quantity: 2, fulfilment }, DEV_AREA);
    if (shopOf(c, STORE).subtotal >= 250) break;
  }
}
async function unpaidPickup() {
  await fill();
  const preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'pickup' });
  return orders.placeOrder(pickupRequest(STORE, preview), `k-${Math.random()}`);
}
const stockOf = async (productId) => (await stores.getStoreProduct(STORE, productId, DEV_AREA)).availableQuantity;

let logSpy;
beforeEach(async () => {
  await resetMockDb();
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  await switchTo('customer_dev');
});
afterEach(() => logSpy.mockRestore());

describe('separate orders per shop', () => {
  it('checking out one shop leaves the other shop in the cart', async () => {
    await fill();
    await cart.addItem({ storeId: OTHER, productId: (await stores.getStoreProducts(OTHER, DEV_AREA, { inStock: true })).items[0].productId }, DEV_AREA);
    const order = await orderPickup(STORE);
    expect(order.store.id).toBe(STORE);
    expect((await cart.getCart()).shops.map((s) => s.store.id)).toEqual([OTHER]);
  });
});

describe('online payment', () => {
  it('the shop, the OTP and notifications wait until the payment is verified', async () => {
    const order = await unpaidPickup();
    expect(order).toMatchObject({ status: 'pending_payment', payment: { method: 'upi', status: 'pending' } });
    await expect(orders.getPickupOtp(order.id)).rejects.toMatchObject({ status: 409 });
    expect(logSpy.mock.calls.some((c) => String(c[0]).includes('pickup code'))).toBe(false);
    await switchTo('shop_dev');
    expect((await shop.getOrders({})).items).toEqual([]);
    await expect(shop.getOrder(order.id)).rejects.toMatchObject({ status: 404 });

    await switchTo('customer_dev');
    expect(await orders.sendTestPaymentResult(order.id, 'success')).toMatchObject({ status: 'paid', orderStatus: 'placed', reference: expect.stringMatching(/^UPI-/) });
    expect(await orders.getPickupOtp(order.id)).toMatchObject({ code: expect.stringMatching(/^\d{4}$/) });
    await switchTo('shop_dev');
    expect((await shop.getOrders({})).items.map((o) => o.id)).toEqual([order.id]);
  });

  it('a failed payment can be retried', async () => {
    const order = await unpaidPickup();
    expect(await orders.sendTestPaymentResult(order.id, 'failure')).toMatchObject({ status: 'failed', orderStatus: 'pending_payment' });
    await expect(orders.sendTestPaymentResult(order.id, 'success')).rejects.toMatchObject({ code: 'PAYMENT_CLOSED' });
    expect(await orders.retryPayment(order.id)).toMatchObject({ status: 'pending' });
    expect(await orders.sendTestPaymentResult(order.id, 'success')).toMatchObject({ status: 'paid' });
    await expect(orders.cancelPayment(order.id)).rejects.toMatchObject({ code: 'PAYMENT_CLOSED' });
  });

  it.each(['cancelled', 'expired'])('a %s payment puts the stock and the cart back', async (how) => {
    const order = await unpaidPickup();
    const line = order.items[0];
    const held = await stockOf(line.productId);
    if (how === 'cancelled') await orders.cancelPayment(order.id);
    else {
      const db = await load();
      db.orders.find((o) => o.id === order.id).payment.expiresAt = new Date(Date.now() - 1000).toISOString();
      await save();
    }
    expect(await orders.getPayment(order.id)).toMatchObject({ status: how, orderStatus: 'cancelled' });
    expect(await stockOf(line.productId)).toBe(held + line.quantity);
    expect(shopOf(await cart.getCart(), STORE).itemCount).toBe(order.itemCount);
  });

  it('asks for a refund when a paid order is cancelled', async () => {
    await fill();
    const order = await orderPickup(STORE);
    expect((await orders.cancelOrder(order.id, 'Changed my mind')).payment).toMatchObject({ status: 'refund_pending' });
  });

  it('nobody else can read or finish the payment', async () => {
    const order = await unpaidPickup();
    await switchTo('shop_dev');
    await expect(orders.getPayment(order.id)).rejects.toMatchObject({ status: 404 });
    await expect(orders.sendTestPaymentResult(order.id, 'success')).rejects.toMatchObject({ status: 404 });
  });
});

describe('store pickup', () => {
  it('needs an offered time and accepts UPI only', async () => {
    await fill();
    const preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'pickup' });
    const req = pickupRequest(STORE, preview);
    await expect(orders.placeOrder({ ...req, pickupSlot: undefined }, 'a')).rejects.toMatchObject({ status: expect.any(Number) });
    await expect(orders.placeOrder({ ...req, pickupSlot: '2020-01-01T10:00:00.000Z' }, 'b')).rejects.toMatchObject({ status: expect.any(Number) });
    await expect(orders.placeOrder({ ...req, paymentMethod: 'cod' }, 'c')).rejects.toMatchObject({ fieldErrors: { paymentMethod: expect.any(String) } });
    expect((await orders.getOrders()).items).toEqual([]);
  });

  it('builds slots from the shop hours, leaving time to pack', () => {
    const hours = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((day) => ({ day, open: '09:00', close: '21:00', closed: day === 'sun' }));
    const at = (h, m, day = 16) => new Date(2026, 11, day, h, m); // Wednesday 16 December 2026
    const first = (now) => new Date(pickupSlots({ hours }, now)[0].startsAt);
    expect(first(at(10, 5))).toEqual(at(10, 30));
    expect(first(at(6, 0))).toEqual(at(9, 0));
    expect(first(at(22, 0))).toEqual(at(9, 0, 17));
    expect(first(at(22, 0, 19))).toEqual(at(9, 0, 21)); // Saturday night → Monday
    expect(pickupSlots({ hours: hours.map((h) => ({ ...h, closed: true })) })).toEqual([]);
  });

  it('tells the shop once when the customer arrives, and shows the time', async () => {
    await fill();
    const order = await orderPickup(STORE);
    const { store } = await orders.getTracking(order.id);
    expect(store.phone).toBeTruthy();
    expect(await orders.reportPickupPosition(order.id, { latitude: store.latitude + 0.005, longitude: store.longitude })).toMatchObject({ arrived: false, shopNotifiedAt: null, travel: { isEstimate: true } });
    const first = await orders.reportPickupPosition(order.id, store);
    expect(first).toMatchObject({ arrived: true, shopNotifiedAt: expect.any(String) });
    expect((await orders.reportPickupPosition(order.id, store)).shopNotifiedAt).toBe(first.shopNotifiedAt);
    await switchTo('shop_dev');
    expect((await getNotifications({})).items.filter((n) => n.type === 'customer_arrived')).toHaveLength(1);
    expect(await shop.getOrder(order.id)).toMatchObject({ arrivedAt: first.shopNotifiedAt, pickupSlot: { startsAt: expect.any(String) } });
  });

  it('estimates travel only from real coordinates', () => {
    expect(estimateTravel(null, DEV_AREA)).toBeNull();
    expect(estimateTravel(DEV_AREA, NEAR_STORE)).toMatchObject({ mode: 'walk', minutes: expect.any(Number) });
  });
});

describe('delivery progress', () => {
  const doneKeys = (tr) => progressStages(tr).filter((s) => s.done).map((s) => s.key);

  it('moves accepted → packed → out → delivered, and shows phone numbers only while active', async () => {
    const addr = await addresses.createAddress({ type: 'home', house: 'Flat 2', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', ...NEAR_STORE });
    await fill('delivery');
    const preview = await orders.getCheckoutPreview({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id });
    const order = await orders.placeOrder({ storeId: STORE, fulfilment: 'delivery', addressId: addr.id, paymentMethod: 'cod', expectedTotal: preview.total }, 'k-d');
    const { code } = await orders.getDeliveryOtp(order.id);
    expect(doneKeys(await orders.getTracking(order.id))).toEqual([]);

    await switchTo('shop_dev');
    for (const a of ['accept', 'start_preparing', 'mark_ready']) await shop.orderAction(order.id, a);
    await switchTo('rider_dev');
    await rider.setOnline(true);
    await rider.sendLocation({ ...DEV_AREA, accuracy: 10 });
    await rider.acceptOffer(order.id);
    await rider.confirmPickup(order.id);

    await switchTo('customer_dev');
    const tr = await orders.getTracking(order.id);
    expect(doneKeys(tr)).toEqual(expect.arrayContaining(['accepted', 'packed']));
    expect(doneKeys(tr)).not.toContain('delivered');
    expect(tr.etaMinutes).toBeGreaterThan(0);
    expect(tr.partner.phone).toBeTruthy();

    await switchTo('rider_dev');
    await rider.deliver(order.id, code);
    await switchTo('customer_dev');
    const after = await orders.getTracking(order.id);
    expect(progressStages(after).every((s) => s.done)).toBe(true);
    expect(after.partner?.phone).toBeFalsy();
    expect(after.store.phone).toBeFalsy();
  });
});

describe('reorder', () => {
  it('puts the items back in that shop’s cart and names what is missing', async () => {
    await fill();
    const order = await orderPickup(STORE);
    const back = await orders.reorder(order.id);
    expect(back).toMatchObject({ storeId: STORE, unavailable: [] });
    expect(shopOf(back.cart, STORE).itemCount).toBe(order.itemCount);

    await cart.clearCart();
    const gone = order.items[0];
    const db = await load();
    db.sold[gone.storeProductId] = 100000; // sold out meanwhile
    await save();
    const partial = await orders.reorder(order.id);
    expect(partial.unavailable).toHaveLength(1);
    expect(shopOf(partial.cart, STORE)?.items.map((i) => i.productId) ?? []).not.toContain(gone.productId);
  });
});

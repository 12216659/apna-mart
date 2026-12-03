// F11 notifications (dev mock, draft contract) + F10b catalogue moderation rules.
import i18n from '../i18n';
import * as auth from '../services/authService';
import * as admin from '../services/adminService';
import * as cart from '../services/cartService';
import * as catalog from '../services/catalogService';
import * as orders from '../services/orderService';
import * as shop from '../services/shopService';
import * as stores from '../services/storeService';
import * as notifications from '../services/notificationService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { notificationText } from '../context/NotificationContext';
import { notificationTarget } from '../components/common/NotificationBanner';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.setTimeout(60000);

const switchTo = async (identifier) => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier, password: DEV_PASSWORD });
};

async function placePickupOrder(storeId = 'st_dev2') {
  await switchTo('customer_dev');
  const items = (await stores.getStoreProducts(storeId, DEV_AREA, { inStock: true }, { pageSize: 50 })).items.filter((p) => p.availableQuantity >= 5);
  for (const p of items) {
    const c = await cart.addItem({ storeId, productId: p.productId, quantity: 2, fulfilment: 'pickup' }, DEV_AREA);
    if (c.subtotal >= 250) break;
  }
  const preview = await orders.getCheckoutPreview({ fulfilment: 'pickup' });
  return orders.placeOrder({ fulfilment: 'pickup', paymentMethod: 'cod', expectedTotal: preview.total }, `k-${Math.random()}`);
}

beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
});

describe('notifications (F11)', () => {
  it('placing an order notifies the customer and the shop owner', async () => {
    const order = await placePickupOrder();
    const mine = await notifications.getNotifications();
    expect(mine.items[0]).toMatchObject({ type: 'order_placed', read: false, data: { orderId: order.id } });
    expect(mine.unreadCount).toBe(1);

    await switchTo('shop_dev');
    const shopList = await notifications.getNotifications();
    expect(shopList.items[0]).toMatchObject({ type: 'new_order', data: { orderId: order.id } });

    await shop.orderAction(order.id, 'accept');
    await switchTo('customer_dev');
    expect((await notifications.getNotifications()).items[0]).toMatchObject({ type: 'order_accepted' });
  });

  it('marks one and all as read', async () => {
    const order = await placePickupOrder();
    await switchTo('shop_dev');
    await shop.orderAction(order.id, 'accept');
    await switchTo('customer_dev');
    const list = await notifications.getNotifications();
    expect(list.unreadCount).toBe(2);
    expect(await notifications.markRead(list.items[0].id)).toEqual({ unreadCount: 1 });
    expect(await notifications.markAllRead()).toEqual({ unreadCount: 0 });
    expect((await notifications.getUnreadCount()).unreadCount).toBe(0);
    await expect(notifications.markRead('ntf_missing')).rejects.toMatchObject({ status: 404 });
  });

  it('preferences are per role and switch notifications off', async () => {
    await switchTo('shop_dev');
    expect((await notifications.getPreferences()).keys).toEqual(['newOrders']);
    await switchTo('customer_dev');
    expect(await notifications.getPreferences()).toEqual({ keys: ['orderUpdates', 'offers'], preferences: { orderUpdates: true, offers: false } });
    await expect(notifications.updatePreferences({ newOrders: false })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await notifications.updatePreferences({ orderUpdates: false });
    await placePickupOrder();
    expect((await notifications.getNotifications()).items).toHaveLength(0);
  });

  it('validates push tokens', async () => {
    await switchTo('customer_dev');
    await expect(notifications.registerDevice('not-a-token')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(await notifications.registerDevice('ExponentPushToken[abc]')).toEqual({ registered: true });
    expect(await notifications.unregisterDevice('ExponentPushToken[abc]')).toEqual({ removed: true });
  });

  it('push is unavailable on web/tests without a project id', () => {
    expect(notifications.pushUnavailableReason()).not.toBeNull();
  });

  it('shows notifications in the chosen language', async () => {
    const n = { type: 'order_delivered', title: 'Delivered', body: 'Order AM-1 was delivered.', params: { number: 'AM-1' } };
    await i18n.changeLanguage('hi');
    expect(notificationText(n, i18n.t).body).toContain('AM-1');
    expect(notificationText(n, i18n.t).title).not.toBe('Delivered');
    // Unknown type falls back to the server's English text.
    expect(notificationText({ ...n, type: 'something_new' }, i18n.t).title).toBe('Delivered');
    await i18n.changeLanguage('en');
  });

  it('opens the right screen per role', () => {
    expect(notificationTarget({ data: { orderId: 'o1' } }, 'customer')).toEqual(['OrderDetails', { orderId: 'o1' }]);
    expect(notificationTarget({ data: { orderId: 'o1', route: 'DeliveryOtp' } }, 'customer')).toEqual(['DeliveryOtp', { orderId: 'o1' }]);
    expect(notificationTarget({ data: { orderId: 'o1' } }, 'shopkeeper')).toEqual(['ShopOrderDetails', { orderId: 'o1' }]);
    expect(notificationTarget({ data: {} }, 'delivery')[0]).toBe('DeliveryTabs');
    expect(notificationTarget({ data: {} }, 'customer')).toBeNull();
  });
});

describe('catalogue moderation (F10b)', () => {
  it('a hidden category disappears for customers', async () => {
    await switchTo('admin_dev');
    const cats = await admin.getCategories();
    const target = (Array.isArray(cats) ? cats : cats.items)[0];
    await admin.updateCategory(target.id, { isActive: false });
    await switchTo('customer_dev');
    expect((await catalog.getCategories()).map((c) => c.id)).not.toContain(target.id);
  });

  it('a blocked product is hidden and the shop cannot switch it back on', async () => {
    await switchTo('shop_dev');
    const sp = (await shop.getProducts({ status: 'active', pageSize: 50 })).items[0];

    await switchTo('admin_dev');
    await expect(admin.setProductBlocked(sp.productId, true)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await admin.setProductBlocked(sp.productId, true, 'Wrong label');

    await switchTo('customer_dev');
    const live = await stores.getStoreProducts('st_dev2', DEV_AREA, {}, { pageSize: 200 });
    expect(live.items.map((p) => p.productId)).not.toContain(sp.productId);

    await switchTo('shop_dev');
    const after = (await shop.getProducts({ pageSize: 200 })).items.find((x) => x.id === sp.id);
    expect(after).toMatchObject({ isBlocked: true, isActive: false });
    await expect(shop.updateProduct(sp.id, { isActive: true })).rejects.toMatchObject({ status: 409, code: 'PRODUCT_BLOCKED' });
  });
});

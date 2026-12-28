// Deep links. Because only the current role's navigator is mounted, a link to another role's
// route simply doesn't resolve. Screen params are re-validated against the backend by each screen.
import * as ExpoLinking from 'expo-linking';

const linking = {
  prefixes: [ExpoLinking.createURL('/'), 'apnamart://'],
  config: {
    screens: {
      // customer
      StoreDetails: 'store/:storeId',
      ProductDetails: 'store/:storeId/product/:productId', // product prices/stock are per store
      OrderDetails: 'order/:orderId',
      OrderTracking: 'order/:orderId/track',
      Payment: 'order/:orderId/payment', // public/payment-return.html leads back here after paying
      Notifications: 'notifications',
      // shopkeeper
      ShopOrderDetails: 'shop/order/:orderId',
      // delivery
      AssignmentDetails: 'delivery/assignment/:assignmentId',
      // admin (web paths)
      AdminDashboard: 'admin',
      AdminCustomers: 'admin/customers',
      AdminStores: 'admin/stores',
      AdminDelivery: 'admin/delivery',
      AdminProducts: 'admin/products',
      AdminReports: 'admin/reports',
      AdminSettings: 'admin/settings',
      AdminStoreDetail: 'admin/stores/:id',
      AdminUserDetail: 'admin/users/:id',
      AdminProductDetail: 'admin/products/:id',
      AdminApplicationDetail: 'admin/applications/:id',
      AdminOrderDetail: 'admin/orders/:id',
    },
  },
};

export default linking;

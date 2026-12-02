import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { TabBar } from '../components/common';
import { placeholder } from './placeholder';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function ShopTabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="ShopDashboard" component={placeholder('ShopDashboard', 'tabs.dashboard', 'F7')} options={{ title: t('tabs.dashboard'), tabBarIconName: 'grid' }} />
      <Tab.Screen name="ShopOrders" component={placeholder('ShopOrders', 'tabs.orders', 'F7')} options={{ title: t('tabs.orders'), tabBarIconName: 'receipt' }} />
      <Tab.Screen name="ShopProducts" component={placeholder('ShopProducts', 'tabs.products', 'F7')} options={{ title: t('tabs.products'), tabBarIconName: 'pricetags' }} />
      <Tab.Screen name="ShopInventory" component={placeholder('ShopInventory', 'tabs.inventory', 'F7')} options={{ title: t('tabs.inventory'), tabBarIconName: 'cube' }} />
      <Tab.Screen name="ShopMore" component={placeholder('ShopMore', 'tabs.more', 'F7')} options={{ title: t('tabs.more'), tabBarIconName: 'ellipsis-horizontal-circle' }} />
    </Tab.Navigator>
  );
}

const STACK_ROUTES = [
  ['ShopPendingApproval', 'Pending approval', 'F7'],
  ['ShopOrderDetails', 'Order', 'F7'],
  ['ProductForm', 'Product', 'F7'],
  ['StockHistory', 'Stock history', 'F7'],
  ['Earnings', 'Earnings', 'F7'],
  ['StoreSettings', 'Store settings', 'F7'],
  ['StoreProfileEdit', 'Store profile', 'F7'],
  ['StoreHours', 'Store hours', 'F7'],
  ['DeliveryConfig', 'Delivery & pickup', 'F7'],
];

export default function ShopkeeperNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ShopTabs" component={ShopTabs} />
      {STACK_ROUTES.map(([name, title, phase]) => (
        <Stack.Screen key={name} name={name} component={placeholder(name, title, phase, { back: true })} />
      ))}
    </Stack.Navigator>
  );
}

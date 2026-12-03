// Shopkeeper app (F7). Only reached when approved – selectNavigator shows Pending approval otherwise.
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { TabBar } from '../components/common';
import ShopDashboardScreen from '../screens/shopkeeper/ShopDashboardScreen';
import ShopOrdersScreen from '../screens/shopkeeper/ShopOrdersScreen';
import ShopOrderDetailsScreen from '../screens/shopkeeper/ShopOrderDetailsScreen';
import ShopProductsScreen from '../screens/shopkeeper/ShopProductsScreen';
import ProductFormScreen from '../screens/shopkeeper/ProductFormScreen';
import ShopInventoryScreen from '../screens/shopkeeper/ShopInventoryScreen';
import StockHistoryScreen from '../screens/shopkeeper/StockHistoryScreen';
import EarningsScreen from '../screens/shopkeeper/EarningsScreen';
import StoreSettingsScreen from '../screens/shopkeeper/StoreSettingsScreen';
import ShopMoreScreen from '../screens/shopkeeper/ShopMoreScreen';
import { accountScreens } from './accountScreens';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function ShopTabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="ShopDashboard" component={ShopDashboardScreen} options={{ title: t('tabs.dashboard'), tabBarIconName: 'grid' }} />
      <Tab.Screen name="ShopOrders" component={ShopOrdersScreen} options={{ title: t('tabs.orders'), tabBarIconName: 'receipt' }} />
      <Tab.Screen name="ShopProducts" component={ShopProductsScreen} options={{ title: t('tabs.products'), tabBarIconName: 'pricetags' }} />
      <Tab.Screen name="ShopInventory" component={ShopInventoryScreen} options={{ title: t('tabs.inventory'), tabBarIconName: 'cube' }} />
      <Tab.Screen name="ShopMore" component={ShopMoreScreen} options={{ title: t('tabs.more'), tabBarIconName: 'ellipsis-horizontal-circle' }} />
    </Tab.Navigator>
  );
}

export default function ShopkeeperNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ShopTabs" component={ShopTabs} />
      <Stack.Screen name="ShopOrderDetails" component={ShopOrderDetailsScreen} />
      <Stack.Screen name="ProductForm" component={ProductFormScreen} />
      <Stack.Screen name="StockHistory" component={StockHistoryScreen} />
      <Stack.Screen name="Earnings" component={EarningsScreen} />
      <Stack.Screen name="StoreSettings" component={StoreSettingsScreen} />
      {accountScreens(Stack)}
    </Stack.Navigator>
  );
}

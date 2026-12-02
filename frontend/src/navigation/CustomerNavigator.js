import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { TabBar } from '../components/common';
import ComponentGalleryScreen from '../screens/dev/ComponentGalleryScreen';
import env from '../config/env';
import { placeholder } from './placeholder';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function CustomerTabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="HomeTab" component={placeholder('HomeTab', 'tabs.home', 'F4', { cart: true })} options={{ title: t('tabs.home'), tabBarIconName: 'home' }} />
      <Tab.Screen name="StoresTab" component={placeholder('StoresTab', 'tabs.stores', 'F4', { cart: true })} options={{ title: t('tabs.stores'), tabBarIconName: 'storefront' }} />
      <Tab.Screen name="OrdersTab" component={placeholder('OrdersTab', 'tabs.orders', 'F6/F9')} options={{ title: t('tabs.orders'), tabBarIconName: 'receipt' }} />
      <Tab.Screen name="FavouritesTab" component={placeholder('FavouritesTab', 'tabs.favourites', 'F5')} options={{ title: t('tabs.favourites'), tabBarIconName: 'heart' }} />
      <Tab.Screen name="ProfileTab" component={placeholder('ProfileTab', 'tabs.profile', 'F2/F11')} options={{ title: t('tabs.profile'), tabBarIconName: 'person' }} />
    </Tab.Navigator>
  );
}

// Screens pushed above the tabs (shared across tabs so the cart/back stack behaves consistently).
const STACK_ROUTES = [
  ['LocationPicker', 'Choose location', 'F3'],
  ['AddressList', 'Saved addresses', 'F3'],
  ['AddressForm', 'Address', 'F3'],
  ['Search', 'Search', 'F4'],
  ['Categories', 'Categories', 'F4'],
  ['NearbyStores', 'Nearby stores', 'F4'],
  ['StoreDetails', 'Store', 'F4'],
  ['ProductDetails', 'Details', 'F5'],
  ['Cart', 'Cart', 'F6'],
  ['Checkout', 'Checkout', 'F6'],
  ['OrderConfirmation', 'Order placed', 'F6'],
  ['OrderDetails', 'Order details', 'F9'],
  ['OrderTracking', 'Track order', 'F9'],
  ['DeliveryOtp', 'Delivery OTP', 'F9'],
  ['DeliverySuccess', 'Delivered', 'F9'],
  ['Notifications', 'Notifications', 'F11'],
  ['EditProfile', 'Edit profile', 'F2'],
  ['LanguageSettings', 'Language', 'F11'],
  ['NotificationSettings', 'Notification settings', 'F11'],
];

export default function CustomerNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="CustomerTabs" component={CustomerTabs} />
      {STACK_ROUTES.map(([name, title, phase]) => (
        <Stack.Screen key={name} name={name} component={placeholder(name, title, phase, { back: true })} />
      ))}
      {env.enableDevTools ? <Stack.Screen name="DevGallery" component={ComponentGalleryScreen} /> : null}
    </Stack.Navigator>
  );
}

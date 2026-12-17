import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { TabBar } from '../components/common';
import SizePickerProvider from '../components/product/SizePickerProvider';
import ComponentGalleryScreen from '../screens/dev/ComponentGalleryScreen';
import ProfileScreen from '../screens/customer/profile/ProfileScreen';
import EditProfileScreen from '../screens/customer/profile/EditProfileScreen';
import { AccountPasswordScreen, ChangePhoneScreen, DeleteAccountScreen } from '../screens/customer/profile/AccountSecurityScreens';
import LocationSetupScreen from '../screens/location/LocationSetupScreen';
import LocationPickerScreen from '../screens/location/LocationPickerScreen';
import AddressListScreen from '../screens/customer/addresses/AddressListScreen';
import AddressFormScreen from '../screens/customer/addresses/AddressFormScreen';
import { useLocation } from '../context/LocationContext';
import { useCart } from '../context/CartContext';
import CartSummaryBar from '../components/order/CartSummaryBar';
import HomeScreen from '../screens/customer/home/HomeScreen';
import NearbyStoresScreen from '../screens/customer/stores/NearbyStoresScreen';
import StoreDetailsScreen from '../screens/customer/stores/StoreDetailsScreen';
import CategoriesScreen from '../screens/customer/categories/CategoriesScreen';
import SearchScreen from '../screens/customer/search/SearchScreen';
import ProductDetailsScreen from '../screens/customer/product/ProductDetailsScreen';
import FavouritesScreen from '../screens/customer/favourites/FavouritesScreen';
import CartScreen from '../screens/customer/cart/CartScreen';
import ShopCartScreen from '../screens/customer/cart/ShopCartScreen';
import CheckoutScreen from '../screens/customer/checkout/CheckoutScreen';
import PaymentScreen from '../screens/customer/checkout/PaymentScreen';
import OrderConfirmationScreen from '../screens/customer/orders/OrderConfirmationScreen';
import MyOrdersScreen from '../screens/customer/orders/MyOrdersScreen';
import OrderDetailsScreen from '../screens/customer/orders/OrderDetailsScreen';
import OrderTrackingScreen from '../screens/customer/orders/OrderTrackingScreen';
import DeliverySuccessScreen from '../screens/customer/orders/DeliverySuccessScreen';
import DeliveryOtpScreen from '../screens/customer/orders/DeliveryOtpScreen';
import env from '../config/env';
import { accountScreens } from './accountScreens';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

// Tabs where the floating cart bar appears (quick-commerce pattern: the cart is always one tap away).
const CART_BAR_TABS = ['HomeTab', 'StoresTab', 'FavouritesTab'];

function FloatingCart({ state, navigation }) {
  const { t } = useTranslation();
  const { shops, shopCount, itemCount, subtotal } = useCart();
  const current = state.routes[state.index]?.name;
  if (!itemCount || !CART_BAR_TABS.includes(current)) return null;
  return <CartSummaryBar itemCount={itemCount} subtotal={subtotal} storeName={shopCount > 1 ? t('cart.shops', { count: shopCount }) : shops[0]?.store?.name} onPress={() => navigation.navigate('Cart')} />;
}

function CustomerTabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <TabBar {...props} accessory={<FloatingCart {...props} />} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: t('tabs.home'), tabBarIconName: 'home' }} />
      <Tab.Screen name="StoresTab" component={NearbyStoresScreen} options={{ title: t('tabs.stores'), tabBarIconName: 'storefront' }} />
      <Tab.Screen name="OrdersTab" component={MyOrdersScreen} options={{ title: t('tabs.orders'), tabBarIconName: 'receipt' }} />
      <Tab.Screen name="FavouritesTab" component={FavouritesScreen} options={{ title: t('tabs.favourites'), tabBarIconName: 'heart' }} />
      <Tab.Screen name="ProfileTab" component={ProfileScreen} options={{ title: t('tabs.profile'), tabBarIconName: 'person' }} />
    </Tab.Navigator>
  );
}

// Screens pushed above the tabs are shared across tabs so the cart/back stack behaves consistently.
// (Language is chosen inline on Profile; notifications/help/legal come from accountScreens.)

/**
 * Customers confirm their location every time the app opens (stores are shown by service range):
 * the first time on LocationSetup, later on the map with the last location already selected.
 */
export default function CustomerNavigator() {
  const { selected, ready } = useLocation();
  if (!ready) return null;
  return (
    <SizePickerProvider>
      <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName={selected ? 'LocationPicker' : 'LocationSetup'}>
        <Stack.Screen name="CustomerTabs" component={CustomerTabs} />
        <Stack.Screen name="LocationSetup" component={LocationSetupScreen} />
        <Stack.Screen name="LocationPicker" component={LocationPickerScreen} initialParams={{ mode: 'confirm' }} />
        <Stack.Screen name="AddressList" component={AddressListScreen} />
        <Stack.Screen name="AddressForm" component={AddressFormScreen} />
        <Stack.Screen name="Search" component={SearchScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Categories" component={CategoriesScreen} />
        <Stack.Screen name="StoreDetails" component={StoreDetailsScreen} />
        <Stack.Screen name="ProductDetails" component={ProductDetailsScreen} />
        <Stack.Screen name="Cart" component={CartScreen} />
        <Stack.Screen name="ShopCart" component={ShopCartScreen} />
        <Stack.Screen name="Checkout" component={CheckoutScreen} />
        <Stack.Screen name="Payment" component={PaymentScreen} options={{ gestureEnabled: false }} />
        <Stack.Screen name="OrderConfirmation" component={OrderConfirmationScreen} options={{ gestureEnabled: false }} />
        <Stack.Screen name="OrderDetails" component={OrderDetailsScreen} />
        <Stack.Screen name="OrderTracking" component={OrderTrackingScreen} />
        <Stack.Screen name="DeliveryOtp" component={DeliveryOtpScreen} />
        <Stack.Screen name="DeliverySuccess" component={DeliverySuccessScreen} options={{ gestureEnabled: false }} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="ChangePhone" component={ChangePhoneScreen} />
        <Stack.Screen name="AccountPassword" component={AccountPasswordScreen} />
        <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
        {accountScreens(Stack)}
        {env.enableDevTools ? <Stack.Screen name="DevGallery" component={ComponentGalleryScreen} /> : null}
      </Stack.Navigator>
    </SizePickerProvider>
  );
}

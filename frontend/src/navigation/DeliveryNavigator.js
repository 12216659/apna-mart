import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { TabBar } from '../components/common';
import { placeholder } from './placeholder';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function DeliveryTabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="DeliveryDashboard" component={placeholder('DeliveryDashboard', 'tabs.dashboard', 'F8')} options={{ title: t('tabs.dashboard'), tabBarIconName: 'speedometer' }} />
      <Tab.Screen name="Assigned" component={placeholder('Assigned', 'tabs.assigned', 'F8')} options={{ title: t('tabs.assigned'), tabBarIconName: 'bicycle' }} />
      <Tab.Screen name="DeliveryHistory" component={placeholder('DeliveryHistory', 'tabs.history', 'F8')} options={{ title: t('tabs.history'), tabBarIconName: 'time' }} />
      <Tab.Screen name="DeliveryProfile" component={placeholder('DeliveryProfile', 'tabs.profile', 'F8')} options={{ title: t('tabs.profile'), tabBarIconName: 'person' }} />
    </Tab.Navigator>
  );
}

const STACK_ROUTES = [
  ['DeliveryPendingApproval', 'Pending approval', 'F8'],
  ['AssignmentDetails', 'Delivery details', 'F8'],
  ['DeliveryNavigation', 'Navigation', 'F8'],
  ['PickupConfirm', 'Confirm pickup', 'F8'],
  ['DeliveryOtpEntry', 'Enter OTP', 'F8'],
  ['CompletionResult', 'Delivery complete', 'F8'],
];

export default function DeliveryNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="DeliveryTabs" component={DeliveryTabs} />
      {STACK_ROUTES.map(([name, title, phase]) => (
        <Stack.Screen key={name} name={name} component={placeholder(name, title, phase, { back: true })} />
      ))}
    </Stack.Navigator>
  );
}

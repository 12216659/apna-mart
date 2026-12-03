// Delivery partner app (F8). Only reached when approved – selectNavigator shows Pending approval
// otherwise. Location is shared (foreground) for as long as the partner is online.
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { TabBar } from '../components/common';
import DeliveryDashboardScreen from '../screens/delivery/DeliveryDashboardScreen';
import ActiveDeliveryScreen from '../screens/delivery/ActiveDeliveryScreen';
import DeliveryHistoryScreen from '../screens/delivery/DeliveryHistoryScreen';
import DeliveryProfileScreen from '../screens/delivery/DeliveryProfileScreen';
import AssignmentDetailsScreen from '../screens/delivery/AssignmentDetailsScreen';
import CompletionResultScreen from '../screens/delivery/CompletionResultScreen';
import { useDeliveryDashboard, useLocationSharing } from '../hooks/useDelivery';
import { accountScreens } from './accountScreens';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function DeliveryTabs() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="DeliveryDashboard" component={DeliveryDashboardScreen} options={{ title: t('tabs.dashboard'), tabBarIconName: 'speedometer' }} />
      <Tab.Screen name="Assigned" component={ActiveDeliveryScreen} options={{ title: t('tabs.assigned'), tabBarIconName: 'bicycle' }} />
      <Tab.Screen name="DeliveryHistory" component={DeliveryHistoryScreen} options={{ title: t('tabs.history'), tabBarIconName: 'time' }} />
      <Tab.Screen name="DeliveryProfile" component={DeliveryProfileScreen} options={{ title: t('tabs.profile'), tabBarIconName: 'person' }} />
    </Tab.Navigator>
  );
}

export default function DeliveryNavigator() {
  const dash = useDeliveryDashboard();
  // Errors here (offline race, no signal) are retried by the next fix; the dashboard shows status.
  useLocationSharing(Boolean(dash.data?.online));
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="DeliveryTabs" component={DeliveryTabs} />
      <Stack.Screen name="AssignmentDetails" component={AssignmentDetailsScreen} />
      <Stack.Screen name="CompletionResult" component={CompletionResultScreen} options={{ gestureEnabled: false }} />
      {accountScreens(Stack)}
    </Stack.Navigator>
  );
}

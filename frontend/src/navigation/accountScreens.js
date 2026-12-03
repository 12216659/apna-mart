// F11: account screens every signed-in app (customer, shopkeeper, delivery) pushes above its tabs.
import NotificationsScreen from '../screens/shared/NotificationsScreen';
import NotificationSettingsScreen from '../screens/shared/NotificationSettingsScreen';
import HelpScreen from '../screens/shared/HelpScreen';
import LegalScreen from '../screens/shared/LegalScreen';

/** Rendered inside a role's Stack.Navigator: `{accountScreens(Stack)}`. */
export function accountScreens(Stack) {
  return [
    <Stack.Screen key="Notifications" name="Notifications" component={NotificationsScreen} />,
    <Stack.Screen key="NotificationSettings" name="NotificationSettings" component={NotificationSettingsScreen} />,
    <Stack.Screen key="Help" name="Help" component={HelpScreen} />,
    <Stack.Screen key="PrivacyPolicy" name="PrivacyPolicy" component={LegalScreen} initialParams={{ doc: 'privacy' }} />,
    <Stack.Screen key="Terms" name="Terms" component={LegalScreen} initialParams={{ doc: 'terms' }} />,
  ];
}

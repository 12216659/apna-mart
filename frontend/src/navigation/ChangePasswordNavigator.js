// One-screen stack for the forced first-login password change (temporary password). A navigator
// is needed because AuthLayout reads the navigation object.
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import ChangePasswordScreen from '../screens/auth/ChangePasswordScreen';

const Stack = createNativeStackNavigator();

export default function ChangePasswordNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
    </Stack.Navigator>
  );
}

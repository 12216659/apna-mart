import { createNativeStackNavigator } from '@react-navigation/native-stack';

import LandingScreen from '../screens/auth/LandingScreen';
import OnboardingScreen from '../screens/onboarding/OnboardingScreen';
import ComponentGalleryScreen from '../screens/dev/ComponentGalleryScreen';
import env from '../config/env';
import { placeholder } from './placeholder';

const Stack = createNativeStackNavigator();

/** Logged-out stack. Onboarding is the first route until it has been completed once. */
export default function AuthNavigator({ onboarded }) {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName={onboarded ? 'Landing' : 'Onboarding'}>
      {!onboarded ? <Stack.Screen name="Onboarding" component={OnboardingScreen} /> : null}
      <Stack.Screen name="Landing" component={LandingScreen} />
      <Stack.Screen name="Login" component={placeholder('Login', 'Login', 'F2', { back: true })} />
      <Stack.Screen name="Signup" component={placeholder('Signup', 'Sign Up', 'F2', { back: true })} />
      <Stack.Screen name="OtpVerify" component={placeholder('OtpVerify', 'Verify phone', 'F2', { back: true })} />
      <Stack.Screen name="ForgotPassword" component={placeholder('ForgotPassword', 'Forgot password', 'F2', { back: true })} />
      <Stack.Screen name="ShopkeeperRegister" component={placeholder('ShopkeeperRegister', 'Register your store', 'F7', { back: true })} />
      <Stack.Screen name="DeliveryRegister" component={placeholder('DeliveryRegister', 'Become a delivery partner', 'F8', { back: true })} />
      {env.enableDevTools ? <Stack.Screen name="DevGallery" component={ComponentGalleryScreen} /> : null}
    </Stack.Navigator>
  );
}

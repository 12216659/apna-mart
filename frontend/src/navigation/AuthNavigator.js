import { createNativeStackNavigator } from '@react-navigation/native-stack';

import LandingScreen from '../screens/auth/LandingScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import SignupScreen from '../screens/auth/SignupScreen';
import OtpScreen from '../screens/auth/OtpScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';
import ShopkeeperRegisterScreen from '../screens/auth/ShopkeeperRegisterScreen';
import LocationPickerScreen from '../screens/location/LocationPickerScreen';
import OnboardingScreen from '../screens/onboarding/OnboardingScreen';
import ComponentGalleryScreen from '../screens/dev/ComponentGalleryScreen';
import env from '../config/env';
import { placeholder } from './placeholder';

const Stack = createNativeStackNavigator();

/** Logged-out stack. Onboarding is the first route until it has been completed once. */
export default function AuthNavigator({ onboarded }) {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }} initialRouteName={onboarded ? 'Landing' : 'Onboarding'}>
      {!onboarded ? <Stack.Screen name="Onboarding" component={OnboardingScreen} /> : null}
      <Stack.Screen name="Landing" component={LandingScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Signup" component={SignupScreen} />
      <Stack.Screen name="OtpVerify" component={OtpScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
      <Stack.Screen name="ShopkeeperRegister" component={ShopkeeperRegisterScreen} />
      {/* Map pin for the store location during registration (mode 'pin'). */}
      <Stack.Screen name="LocationPicker" component={LocationPickerScreen} />
      <Stack.Screen name="DeliveryRegister" component={placeholder('DeliveryRegister', 'landing.deliverCta', 'F8', { back: true })} />
      {env.enableDevTools ? <Stack.Screen name="DevGallery" component={ComponentGalleryScreen} /> : null}
    </Stack.Navigator>
  );
}

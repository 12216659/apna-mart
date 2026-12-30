import { useEffect } from 'react';
import { AppState, Platform, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import NotificationBanner from './src/components/common/NotificationBanner';
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { NotoSansTelugu_400Regular, NotoSansTelugu_500Medium, NotoSansTelugu_600SemiBold, NotoSansTelugu_700Bold } from '@expo-google-fonts/noto-sans-telugu';
import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_500Medium,
  NotoSansDevanagari_600SemiBold,
  NotoSansDevanagari_700Bold,
} from '@expo-google-fonts/noto-sans-devanagari';

import './src/i18n';
import { ErrorBoundary, OfflineBanner, ToastProvider } from './src/components/common';
import { LanguageProvider, useLanguage } from './src/context/LanguageContext';
import { AuthProvider } from './src/context/AuthContext';
import { LocationProvider } from './src/context/LocationContext';
import { CartProvider } from './src/context/CartContext';
import { NotificationProvider } from './src/context/NotificationContext';
import { LiveUpdates } from './src/hooks/useLiveUpdates';
import RootNavigator from './src/navigation/RootNavigator';
import linking from './src/navigation/linking';
import { colors } from './src/theme';
import { ERROR_CODES } from './src/config/errorCodes';
import { wakeServer } from './src/services/apiClient';

SplashScreen.preventAutoHideAsync().catch(() => {});
wakeServer();

const NO_RETRY = new Set([ERROR_CODES.UNAUTHORIZED, ERROR_CODES.FORBIDDEN, ERROR_CODES.NOT_FOUND, ERROR_CODES.VALIDATION, ERROR_CODES.CONFLICT, ERROR_CODES.NOT_CONFIGURED]);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => !NO_RETRY.has(error?.code) && count < 2,
      staleTime: 30_000,
    },
    mutations: { retry: false }, // never auto-retry writes (orders use idempotency keys explicitly)
  },
});

// Phones: coming back to the app counts as focus, so stale screens reload (browsers do this by themselves).
if (Platform.OS !== 'web') AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));

// Lets UI outside the navigators (notification banner) navigate.
const navigationRef = createNavigationContainerRef();

const navTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: colors.primary, background: colors.background, card: colors.surface, text: colors.textPrimary, border: colors.border },
};

function AppShell() {
  const { ready } = useLanguage();
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;
  return (
    <AuthProvider>
      <LocationProvider>
        <CartProvider>
          <NotificationProvider>
            <LiveUpdates />
            <ToastProvider>
              <View style={{ flex: 1, backgroundColor: colors.background }}>
                <NavigationContainer ref={navigationRef} theme={navTheme} linking={linking} documentTitle={{ formatter: (options) => (options?.title ? `${options.title} · Apna Mart` : 'Apna Mart') }}>
                  <RootNavigator />
                </NavigationContainer>
                <OfflineBanner />
                <NotificationBanner navigationRef={navigationRef} />
              </View>
            </ToastProvider>
          </NotificationProvider>
        </CartProvider>
      </LocationProvider>
    </AuthProvider>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    NotoSansTelugu_400Regular,
    NotoSansTelugu_500Medium,
    NotoSansTelugu_600SemiBold,
    NotoSansTelugu_700Bold,
    NotoSansDevanagari_400Regular,
    NotoSansDevanagari_500Medium,
    NotoSansDevanagari_600SemiBold,
    NotoSansDevanagari_700Bold,
  });

  // If fonts fail to load we still render with system fonts rather than block the app.
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundaryWithLanguage />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function ErrorBoundaryWithLanguage() {
  return (
    <LanguageProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AppShell />
        </QueryClientProvider>
      </ErrorBoundary>
    </LanguageProvider>
  );
}

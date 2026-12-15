// Expo app config. Reads build-time environment and exposes ONLY non-secret values via `extra`.
// Values come from .env (see .env.example) or EAS build profile env (eas.json).

const APP_ENV = process.env.APP_ENV || 'development';

module.exports = () => ({
  expo: {
    name: APP_ENV === 'production' ? 'Apna Mart' : `Apna Mart (${APP_ENV})`,
    slug: 'apna-mart',
    scheme: 'apnamart',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    ios: {
      supportsTablet: true,
      bundleIdentifier: process.env.IOS_BUNDLE_ID || 'com.apnamart.app',
    },
    android: {
      package: process.env.ANDROID_PACKAGE || 'com.apnamart.app',
      adaptiveIcon: {
        backgroundColor: '#159447',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
    },
    web: {
      favicon: './assets/favicon.png',
      bundler: 'metro',
    },
    plugins: [
      'expo-status-bar',
      'expo-secure-store',
      'expo-font',
      ['expo-splash-screen', { backgroundColor: '#159447', image: './assets/splash-icon.png', imageWidth: 160 }],
      'expo-localization',
      ['expo-notifications', { color: '#159447' }], // F11: Android notification tint (brand green)
      'expo-image',
      [
        'expo-location',
        {
          locationWhenInUsePermission: 'Apna Mart uses your location to show the stores that deliver to you and to deliver to the right address.',
        },
      ],
      '@maplibre/maplibre-react-native',
      // Shopkeepers add product photos from the gallery or camera.
      ['expo-image-picker', { photosPermission: 'Apna Mart lets shopkeepers add product photos from the gallery.', cameraPermission: 'Apna Mart lets shopkeepers take product photos.' }],
    ],
    extra: {
      appEnv: APP_ENV,
      apiUrl: process.env.API_URL || '',
      socketUrl: process.env.SOCKET_URL || '',
      mapStyleUrl: process.env.MAP_STYLE_URL || '',
      geocoderUrl: process.env.GEOCODER_URL || '',
      geocoderProvider: process.env.GEOCODER_PROVIDER || 'photon',
      routingUrl: process.env.ROUTING_URL || '',
      googleAndroidClientId: process.env.GOOGLE_ANDROID_CLIENT_ID || '',
      googleIosClientId: process.env.GOOGLE_IOS_CLIENT_ID || '',
      googleWebClientId: process.env.GOOGLE_WEB_CLIENT_ID || '',
      enableDevTools: APP_ENV === 'development' && process.env.ENABLE_DEV_TOOLS === 'true',
      // Dev-only in-app fake backend (src/services/devMocks). Never true outside development.
      enableDevMocks: APP_ENV === 'development' && process.env.ENABLE_DEV_MOCKS === 'true',
      eas: process.env.EAS_PROJECT_ID ? { projectId: process.env.EAS_PROJECT_ID } : undefined,
    },
  },
});

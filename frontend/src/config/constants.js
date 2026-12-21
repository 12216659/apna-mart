// Display-only constants. Business rules (radius, fees, eligibility) are enforced by the backend;
// these values only drive labels and request sizes.

export const PAGE_SIZE = 20;
export const SEARCH_DEBOUNCE_MS = 350;
export const REQUEST_TIMEOUT_MS = 15000;
export const OTP_LENGTH = 6;

export const ROLES = Object.freeze({
  CUSTOMER: 'customer',
  SHOPKEEPER: 'shopkeeper',
  DELIVERY: 'delivery',
  ADMIN: 'admin',
});

export const LANGUAGES = Object.freeze([
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
]);

export const STORAGE_KEYS = Object.freeze({
  ACCESS_TOKEN: 'am.accessToken',
  REFRESH_TOKEN: 'am.refreshToken',
  ONBOARDED: 'am.onboarded',
  LANGUAGE: 'am.language',
  SELECTED_LOCATION: 'am.selectedLocation',
  RECENT_SEARCHES: 'am.recentSearches',
  PUSH_TOKEN: 'am.pushToken', // F11: this device's registered Expo push token
});

// Pending confirmation against docs/API_CONTRACT.md (not yet provided).
export const API_PATHS = Object.freeze({
  REFRESH: '/auth/refresh',
});

/** Weights and sizes offered when a shopkeeper adds a product (saved and shown to customers as written). */
export const UNIT_LABELS = [
  ...['50 g', '100 g', '200 g', '250 g', '500 g', '750 g', '1 kg', '2 kg', '3 kg', '5 kg', '10 kg', '25 kg'],
  ...['100 ml', '200 ml', '250 ml', '500 ml', '750 ml', '1 L', '2 L', '5 L'],
  ...['1 pc', '2 pcs', '4 pcs', '6 pcs', '12 pcs', '1 bunch', '1 pack'],
];

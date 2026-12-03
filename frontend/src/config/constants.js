// Display-only constants. Business rules (radius, fees, eligibility) are enforced by the backend;
// these values only drive labels and request sizes.

export const SERVICE_RADIUS_METRES = 500; // shown in the UI as "within 500 m"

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

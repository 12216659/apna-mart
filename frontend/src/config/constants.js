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
  SENT_CODE: 'am.sentCode', // web only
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

/** The sizes a shop can pick for its own products, by measurement (saved and shown to customers as written). */
export const MEASURES = Object.freeze({
  weight: ['100 g', '250 g', '500 g', '1 kg', '2 kg', '3 kg', '4 kg', '5 kg'],
  volume: ['100 ml', '250 ml', '500 ml', '1 L', '2 L', '3 L', '4 L', '5 L'],
  count: ['2 pcs', '4 pcs', '6 pcs', '12 pcs', '24 pcs'],
});
export const MEASURE_KEYS = ['weight', 'volume', 'count'];
/** Which measurement a saved size belongs to ('' for one not in the lists, e.g. "1 bunch"). Unlisted sizes go by their unit. */
export function measureOf(label) {
  const v = String(label || '').trim();
  const listed = MEASURE_KEYS.find((k) => MEASURES[k].includes(v));
  if (listed) return listed;
  const unit = v.match(/^\d+(?:\.\d+)?\s*([a-z]+)$/i)?.[1]?.toLowerCase();
  if (['g', 'gm', 'kg'].includes(unit)) return 'weight';
  if (['ml', 'l', 'ltr'].includes(unit)) return 'volume';
  if (['pc', 'pcs'].includes(unit)) return 'count';
  return '';
}

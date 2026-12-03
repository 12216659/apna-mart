import * as storage from '../services/storageService';
import { STORAGE_KEYS } from '../config/constants';
import { validateReleaseUrl } from '../config/env';
import { formatCurrency, formatDistance } from '../utils/format';
import { errorMessage } from '../utils/errorMessage';
import { ApiError } from '../services/apiClient';
import { ERROR_CODES } from '../config/errorCodes';
import { selectNavigator, STATUS as AUTH_STATUS } from '../navigation/selectNavigator';
import { colors, pastelFor } from '../theme';
import en from '../i18n/en.json';
import te from '../i18n/te.json';
import hi from '../i18n/hi.json';

function keys(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

describe('storageService', () => {
  it('keeps tokens in SecureStore, not AsyncStorage', async () => {
    const SecureStore = require('expo-secure-store');
    await storage.setTokens({ accessToken: 'a', refreshToken: 'r' });
    expect(SecureStore.__store.get(STORAGE_KEYS.ACCESS_TOKEN)).toBe('a');
    await expect(storage.setJSON(STORAGE_KEYS.ACCESS_TOKEN, 'x')).rejects.toThrow(/SecureStore/);
  });
});

describe('release URL guard', () => {
  it.each([
    ['', 'is not set'],
    ['http://api.apnamart.in', 'must use https'],
    ['https://localhost:4000', 'must not point to localhost or a private network'],
    ['https://192.168.1.10/api', 'must not point to localhost or a private network'],
    ['https://10.0.0.5/api', 'must not point to localhost or a private network'],
  ])('rejects %p', (url, msg) => expect(validateReleaseUrl(url)).toBe(msg));

  it('accepts a public https URL', () => expect(validateReleaseUrl('https://api.apnamart.in/api/v1')).toBeNull());
});

describe('formatters', () => {
  it('formats INR and distances', () => {
    expect(formatCurrency(1234.5)).toBe('₹1,234.5');
    expect(formatCurrency(null)).toBe('');
    expect(formatDistance(320.4)).toBe('320 m');
    expect(formatDistance(1500)).toBe('1.5 km');
  });
});

describe('errorMessage', () => {
  const t = (k) => `t:${k}`;
  it('always translates connectivity errors', () => {
    expect(errorMessage(new ApiError({ code: ERROR_CODES.NETWORK, message: 'x' }), t)).toBe('t:errors.network');
  });
  it('prefers a specific backend message', () => {
    expect(errorMessage(new ApiError({ code: 'USERNAME_TAKEN', message: 'Username already taken.' }), t)).toBe('Username already taken.');
  });
  it('falls back to generic text', () => {
    expect(errorMessage(new ApiError({ code: 'WHATEVER' }), t)).toBe('t:errors.generic');
  });
});

describe('role routing', () => {
  it('shows splash while booting or when restore failed', () => {
    expect(selectNavigator({ status: AUTH_STATUS.BOOTING })).toBe('splash');
    expect(selectNavigator({ status: AUTH_STATUS.RESTORE_FAILED, role: 'customer' })).toBe('splash');
  });
  it('mounts only the navigator for the authenticated role', () => {
    for (const role of ['customer', 'shopkeeper', 'delivery', 'admin']) {
      expect(selectNavigator({ status: AUTH_STATUS.AUTHENTICATED, role, user: { role, approvalStatus: 'approved' } })).toBe(role);
    }
  });
  it('holds unapproved shopkeepers and delivery partners on the pending screen', () => {
    for (const role of ['shopkeeper', 'delivery']) {
      expect(selectNavigator({ status: AUTH_STATUS.AUTHENTICATED, role, user: { role, approvalStatus: 'pending' } })).toBe('pending');
      expect(selectNavigator({ status: AUTH_STATUS.AUTHENTICATED, role, user: { role, approvalStatus: 'rejected' } })).toBe('pending');
      expect(selectNavigator({ status: AUTH_STATUS.AUTHENTICATED, role, user: { role } })).toBe('pending');
    }
  });
  it('keeps the splash up until its animation finishes', () => {
    expect(selectNavigator({ status: AUTH_STATUS.ANONYMOUS, splashDone: false })).toBe('splash');
    expect(selectNavigator({ status: AUTH_STATUS.ANONYMOUS, splashDone: true })).toBe('auth');
  });
  it('sends unknown roles and anonymous users to auth', () => {
    expect(selectNavigator({ status: AUTH_STATUS.AUTHENTICATED, role: 'superuser' })).toBe('auth');
    expect(selectNavigator({ status: AUTH_STATUS.ANONYMOUS, role: null })).toBe('auth');
  });
});

describe('i18n', () => {
  it('te and hi have exactly the same keys as en', () => {
    const base = keys(en).sort();
    expect(keys(te).sort()).toEqual(base);
    expect(keys(hi).sort()).toEqual(base);
  });
});

describe('theme', () => {
  it('meets WCAG AA (4.5:1) for body text pairs', () => {
    expect(contrast(colors.textPrimary, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.textSecondary, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.textSecondary, colors.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.primaryDark, colors.primaryTint)).toBeGreaterThanOrEqual(4.5);
  });
  it('white on primary green passes AA for large/bold text (3:1)', () => {
    expect(contrast(colors.textOnPrimary, colors.primary)).toBeGreaterThanOrEqual(3);
  });
  it('assigns stable pastels', () => {
    expect(pastelFor('store-1')).toBe(pastelFor('store-1'));
  });
});

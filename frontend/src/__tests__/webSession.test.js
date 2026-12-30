// Website only: Safari reloads tabs by itself, so a login (and a half-finished one) must survive a page load.
import { Platform } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import '../i18n';

jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ requestPhoneOtp: async () => ({ verificationId: 'v1', phoneMasked: '••01', resendAfter: 30 }) }) }));
jest.mock('../services/storageService', () => {
  const { Platform: P } = require('react-native');
  const before = P.OS;
  P.OS = 'web';
  const real = jest.requireActual('../services/storageService');
  P.OS = before;
  return real;
});

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../context/LanguageContext', () => ({ useLanguage: () => ({ lang: 'en', changeLanguage: () => {} }) }));

const os = Platform.OS;
let tabStore;

function fakeSessionStorage({ blocked = false } = {}) {
  const data = new Map();
  const guard = (fn) => (...args) => {
    if (blocked) throw new Error('SecurityError');
    return fn(...args);
  };
  return { getItem: guard((k) => data.get(k) ?? null), setItem: guard((k, v) => void data.set(k, String(v))), removeItem: guard((k) => void data.delete(k)), data };
}

/** The storage module as a freshly loaded page sees it. */
function loadPage(platform = 'web') {
  let storage;
  jest.isolateModules(() => {
    require('react-native').Platform.OS = platform;
    storage = jest.requireActual('../services/storageService');
  });
  return storage;
}

beforeEach(() => {
  tabStore = fakeSessionStorage();
  global.sessionStorage = tabStore;
});
afterEach(() => {
  delete global.sessionStorage;
  Platform.OS = os;
});

it('web: the session is still there after a page load', async () => {
  await loadPage().setTokens({ accessToken: 'A1', refreshToken: 'R1' });
  expect(await loadPage().getTokens()).toEqual({ accessToken: 'A1', refreshToken: 'R1' });
});

it('web: logging out leaves nothing behind for the next page load', async () => {
  const page = loadPage();
  await page.setTokens({ accessToken: 'A1', refreshToken: 'R1' });
  await page.clearTokens();
  expect(tabStore.data.size).toBe(0);
  expect(await loadPage().getTokens()).toEqual({ accessToken: null, refreshToken: null });
});

it('web: signing in still works when the browser refuses storage', async () => {
  global.sessionStorage = fakeSessionStorage({ blocked: true });
  const page = loadPage();
  await page.setTokens({ accessToken: 'A1', refreshToken: 'R1' });
  expect(await page.getTokens()).toEqual({ accessToken: 'A1', refreshToken: 'R1' });
  await page.clearTokens();
  expect(await page.getTokens()).toEqual({ accessToken: null, refreshToken: null });
});

it('phones: tokens never go to the tab storage', async () => {
  await loadPage('ios').setTokens({ accessToken: 'A1', refreshToken: 'R1' });
  expect(tabStore.data.size).toBe(0);
});

it('web: a code that was sent is remembered for ten minutes, then forgotten', () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  const sent = { verificationId: 'v1', phoneMasked: '••01', phone: '+919000000001', resendAt: 1_030_000 };
  loadPage().rememberSentCode('phone_login', sent);
  expect(loadPage().getSentCode('phone_login')).toEqual(sent);
  expect(loadPage().getSentCode('register')).toBeNull();
  now.mockReturnValue(1_000_000 + 10 * 60_000 + 1);
  expect(loadPage().getSentCode('phone_login')).toBeNull();
  now.mockRestore();
});

it('web: a used code is forgotten, and phones remember none', () => {
  const page = loadPage();
  page.rememberSentCode('phone_login', { verificationId: 'v1' });
  page.rememberSentCode('phone_login', null);
  expect(tabStore.data.size).toBe(0);
  const phone = loadPage('ios');
  phone.rememberSentCode('phone_login', { verificationId: 'v1' });
  expect(phone.getSentCode('phone_login')).toBeNull();
});

describe('the log-in form after a page load', () => {
  const usePhoneOtp = require('../hooks/usePhoneOtp').default;
  const open = () => renderHook(() => usePhoneOtp('phone_login', undefined, { remember: true }));

  it('still waits for the code that was sent, with the same resend wait', async () => {
    const first = await open();
    await act(() => first.result.current.send('+919000000001'));
    const again = await open();
    expect(again.result.current.sent).toMatchObject({ verificationId: 'v1', phone: '+919000000001' });
    expect(again.result.current.code).toBe('');
    expect(again.result.current.wait).toBeGreaterThan(25);
  });

  it.each([
    ['used', (otp) => otp.forget()],
    ['expired', (otp) => otp.reject({ code: 'OTP_EXPIRED' })],
  ])('starts again once the code is %s', async (_, end) => {
    const first = await open();
    await act(() => first.result.current.send('+919000000001'));
    await act(async () => void end(first.result.current));
    expect((await open()).result.current.sent).toBeNull();
  });
});

describe('the start page after a page load', () => {
  const { render } = require('@testing-library/react-native');
  const LandingScreen = require('../screens/auth/LandingScreen').default;
  const { rememberSentCode } = require('../services/storageService');

  it('goes back to the log-in form that waits for a code, and only then', async () => {
    const navigation = { navigate: jest.fn() };
    await render(<LandingScreen navigation={navigation} />);
    expect(navigation.navigate).not.toHaveBeenCalled();
    rememberSentCode('phone_login', { verificationId: 'v1' });
    await render(<LandingScreen navigation={navigation} />);
    await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('Login'));
  });
});

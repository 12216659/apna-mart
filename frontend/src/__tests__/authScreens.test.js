// Login / Signup screen behaviour against the dev mock backend.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import '../i18n';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../components/common';
import LandingScreen from '../screens/auth/LandingScreen';
import ShopManagerOptionsScreen from '../screens/auth/ShopManagerOptionsScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import SignupScreen from '../screens/auth/SignupScreen';
import { load, resetMockDb, setCheckCodes } from '../services/devMocks/mockAuth';
import * as storage from '../services/storageService';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), reset: jest.fn() });
const renderWith = (Screen, navigation) =>
  render(
    <LanguageProvider>
      <AuthProvider>
        <ToastProvider>
          <Screen navigation={navigation} />
        </ToastProvider>
      </AuthProvider>
    </LanguageProvider>
  );

beforeEach(async () => {
  setCheckCodes(true); // the real rules; they are off by default for now
  await resetMockDb();
  await storage.clearTokens();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

/** The code the dev backend "sent" last (it is only ever echoed to the dev console). */
const sentCode = () => console.log.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('[DEV MOCK SMS]')).at(-1).match(/(\d{6})\s*$/)[1];
const slow = { timeout: 4000 };
jest.setTimeout(30000);

describe('Sell on Apna Mart', () => {
  it('opens the shop manager options from Landing, which no longer lists the application check', async () => {
    const navigation = nav();
    await renderWith(LandingScreen, navigation);
    await fireEvent.press(await screen.findByRole('button', { name: 'Sell on Apna Mart' }));
    expect(navigation.navigate).toHaveBeenCalledWith('ShopManagerOptions');
    expect(screen.queryByText('Check my store application')).toBeNull();
  });

  it.each([
    ['Register as Shop Manager', 'ShopkeeperRegister'],
    ['Check my store application', 'ShopApplicationStatus'],
  ])('"%s" opens %s', async (name, route) => {
    const navigation = nav();
    await renderWith(ShopManagerOptionsScreen, navigation);
    await fireEvent.press(await screen.findByRole('button', { name }));
    expect(navigation.navigate).toHaveBeenCalledWith(route);
  });
});

describe('LoginScreen with mobile number + OTP', () => {
  it('validates the number before asking for a code', async () => {
    await renderWith(LoginScreen, nav());
    await fireEvent.changeText(await screen.findByTestId('login-phone'), '12345');
    await fireEvent.press(screen.getByTestId('login-send-otp'));
    expect(await screen.findByText(/valid 10-digit/)).toBeTruthy();
    expect(screen.queryByTestId('phone-otp-input')).toBeNull();
  });

  it('refuses a wrong code, then signs in with the right one; resend waits', async () => {
    await renderWith(LoginScreen, nav());
    await fireEvent.changeText(await screen.findByTestId('login-phone'), '9000000001');
    await fireEvent.press(screen.getByTestId('login-send-otp'));
    const input = await screen.findByTestId('phone-otp-input', {}, slow);
    expect(screen.getByText(/Didn't get it\? Resend in/)).toBeTruthy();
    expect(screen.queryByTestId('phone-otp-resend')).toBeNull();
    const code = sentCode();
    await fireEvent.changeText(input, code === '111111' ? '222222' : '111111');
    await fireEvent.press(screen.getByTestId('login-verify'));
    expect(await screen.findByText(/incorrect code/i, {}, slow)).toBeTruthy();
    expect((await storage.getTokens()).accessToken).toBeFalsy();
    await fireEvent.changeText(screen.getByTestId('phone-otp-input'), code);
    await fireEvent.press(screen.getByTestId('login-verify'));
    await waitFor(async () => expect((await storage.getTokens()).accessToken).toBeTruthy(), slow);
  });

  it('only a proven owner of the number learns that it has no account', async () => {
    const navigation = nav();
    await renderWith(LoginScreen, navigation);
    await fireEvent.changeText(await screen.findByTestId('login-phone'), '9811122233');
    await fireEvent.press(screen.getByTestId('login-send-otp'));
    const input = await screen.findByTestId('phone-otp-input', {}, slow);
    expect(screen.queryByText('There is no account with this mobile number yet.')).toBeNull();
    await fireEvent.changeText(input, sentCode());
    await fireEvent.press(screen.getByTestId('login-verify'));
    expect(await screen.findByText('There is no account with this mobile number yet.', {}, slow)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create an account' })).toBeTruthy();
  });
});

describe('LoginScreen with a password', () => {
  const open = async () => {
    await renderWith(LoginScreen, nav());
    await fireEvent.press(await screen.findByTestId('login-method'));
  };

  it('shows inline validation before calling the server', async () => {
    await open();
    await fireEvent.press(await screen.findByTestId('login-submit'));
    expect(await screen.findByText('Enter your username or mobile number.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
  });

  it('shows the wrong-credentials message from the backend response', async () => {
    await open();
    await fireEvent.changeText(await screen.findByTestId('login-identifier'), 'customer_dev');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'wrongpass1');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText('Incorrect username/phone or password.', {}, { timeout: 3000 })).toBeTruthy();
  });

  it('offers no Google sign-in', async () => {
    await renderWith(LoginScreen, nav());
    expect(await screen.findByTestId('login-method')).toBeTruthy();
    expect(screen.queryByText(/Google/)).toBeNull();
  });
});

describe('SignupScreen', () => {
  const fill = async ({ name = 'Asha Rao', username = 'asha_r', phone = '9811122233', terms = true } = {}) => {
    await fireEvent.changeText(await screen.findByTestId('signup-name'), name);
    await fireEvent.changeText(screen.getByTestId('signup-username'), username);
    await fireEvent.changeText(screen.getByTestId('signup-phone'), phone);
    if (terms) await fireEvent.press(screen.getByTestId('signup-terms'));
  };
  const sendAndEnterCode = async () => {
    await fireEvent.press(screen.getByTestId('signup-send-otp'));
    const input = await screen.findByTestId('phone-otp-input', {}, slow);
    await fireEvent.changeText(input, sentCode());
  };

  it('shows the exact "already have an account" message and a Login instead action', async () => {
    const navigation = nav();
    await renderWith(SignupScreen, navigation);
    await fill({ phone: '9000000001' });
    await fireEvent.press(screen.getByTestId('signup-send-otp'));
    expect(await screen.findByText('You already have an account with this mobile number. Please login instead.', {}, slow)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Login instead' }));
    expect(navigation.replace).toHaveBeenCalledWith('Login');
  });

  it('shows the exact "username taken" message', async () => {
    await renderWith(SignupScreen, nav());
    await fill({ username: 'customer_dev' });
    await sendAndEnterCode();
    await fireEvent.press(screen.getByTestId('signup-submit'));
    expect((await screen.findAllByText('Username already taken. Please choose another username.', {}, slow)).length).toBeGreaterThan(0);
    expect((await storage.getTokens()).accessToken).toBeFalsy();
  });

  it('needs the terms and a verified number', async () => {
    await renderWith(SignupScreen, nav());
    await fill({ terms: false });
    await fireEvent.press(screen.getByTestId('signup-submit'));
    expect(await screen.findByText('Accept the Privacy Policy and Terms to continue.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('signup-terms'));
    await fireEvent.press(screen.getByTestId('signup-submit'));
    expect(await screen.findByText('Verify your mobile number first: tap Send OTP and enter the code.')).toBeTruthy();
    expect((await load()).users.some((u) => u.username === 'asha_r')).toBe(false);
  });

  it('creates the account with a verified number and signs in', async () => {
    await renderWith(SignupScreen, nav());
    await fill();
    await sendAndEnterCode();
    await fireEvent.press(screen.getByTestId('signup-submit'));
    await waitFor(async () => expect((await storage.getTokens()).accessToken).toBeTruthy(), slow);
    expect((await load()).users.find((u) => u.username === 'asha_r')).toMatchObject({ phone: '+919811122233', role: 'customer' });
  });
});

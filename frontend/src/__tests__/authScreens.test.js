// Login / Signup screen behaviour against the dev mock backend.
import { fireEvent, render, screen } from '@testing-library/react-native';

import '../i18n';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../components/common';
import LoginScreen from '../screens/auth/LoginScreen';
import SignupScreen from '../screens/auth/SignupScreen';
import { resetMockDb } from '../services/devMocks/mockAuth';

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
  await resetMockDb();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('LoginScreen', () => {
  it('shows inline validation before calling the server', async () => {
    await renderWith(LoginScreen, nav());
    await fireEvent.press(await screen.findByTestId('login-submit'));
    expect(await screen.findByText('Enter your username or mobile number.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
  });

  it('shows the wrong-credentials message from the backend response', async () => {
    await renderWith(LoginScreen, nav());
    await fireEvent.changeText(await screen.findByTestId('login-identifier'), 'customer_dev');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'wrongpass1');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText('Incorrect username/phone or password.', {}, { timeout: 3000 })).toBeTruthy();
  });

  it('explains that Google sign-in is not set up yet', async () => {
    await renderWith(LoginScreen, nav());
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByText(/Google sign-in isn't set up yet/)).toBeTruthy();
  });
});

describe('SignupScreen', () => {
  const fill = async (overrides = {}) => {
    const v = { name: 'Asha Rao', username: 'asha_r', phone: '9811122233', password: 'secret12', ...overrides };
    await fireEvent.changeText(await screen.findByTestId('signup-name'), v.name);
    await fireEvent.changeText(screen.getByTestId('signup-username'), v.username);
    await fireEvent.changeText(screen.getByTestId('signup-phone'), v.phone);
    await fireEvent.changeText(screen.getByTestId('signup-password'), v.password);
    await fireEvent.changeText(screen.getByTestId('signup-confirm'), v.password);
    await fireEvent.press(screen.getByTestId('signup-submit'));
  };

  it('shows the exact "already have an account" message and a Login instead action', async () => {
    const navigation = nav();
    await renderWith(SignupScreen, navigation);
    await fill({ phone: '9000000001' });
    expect(await screen.findByText('You already have an account with this mobile number. Please login instead.', {}, { timeout: 3000 })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Login instead' }));
    expect(navigation.replace).toHaveBeenCalledWith('Login');
  });

  it('shows the exact "username taken" message', async () => {
    await renderWith(SignupScreen, nav());
    await fill({ username: 'customer_dev' });
    expect((await screen.findAllByText('Username already taken. Please choose another username.', {}, { timeout: 3000 })).length).toBeGreaterThan(0);
  });

  it('goes to OTP verification after a successful registration', async () => {
    const navigation = nav();
    await renderWith(SignupScreen, navigation);
    await fill();
    await screen.findByTestId('signup-submit');
    await new Promise((r) => setTimeout(r, 1200));
    expect(navigation.navigate).toHaveBeenCalledWith('OtpVerify');
  });
});

// The account screens driven by taps and typing: what the customer enters is what the backend gets.
import { useEffect } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import '../i18n';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { ToastProvider } from '../components/common';
import EditProfileScreen from '../screens/customer/profile/EditProfileScreen';
import { AccountPasswordScreen, ChangePhoneScreen, DeleteAccountScreen } from '../screens/customer/profile/AccountSecurityScreens';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import * as auth from '../services/authService';
import * as storage from '../services/storageService';
import * as userService from '../services/userService';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.setTimeout(30000);

const slow = { timeout: 5000 };
const sentCode = () => console.log.mock.calls.map((c) => String(c[0])).filter((m) => / code for /.test(m)).at(-1).match(/(\d{6})\s*$/)[1];

let session;
function WhenSignedIn({ children }) {
  const value = useAuth();
  useEffect(() => {
    session = value;
  });
  return value.user ? children : null; // the app never shows these screens before the session is restored
}
async function open(Screen) {
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  await render(
    <LanguageProvider>
      <AuthProvider>
        <ToastProvider>
          <WhenSignedIn>
            <Screen navigation={navigation} />
          </WhenSignedIn>
        </ToastProvider>
      </AuthProvider>
    </LanguageProvider>
  );
  return navigation;
}
const type = async (id, value) => fireEvent.changeText(await screen.findByTestId(id, {}, slow), value);
const press = async (id) => fireEvent.press(await screen.findByTestId(id, {}, slow));

beforeEach(async () => {
  await resetMockDb();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
});
afterEach(() => jest.restoreAllMocks());

it('changes the mobile number', async () => {
  const navigation = await open(ChangePhoneScreen);
  await type('newphone-input', '98123 45678');
  await press('newphone-send');
  await type('phone-otp-input', await waitFor(async () => (await screen.findByTestId('phone-otp-input')) && sentCode(), slow));
  await press('newphone-confirm');
  await waitFor(() => expect(navigation.goBack).toHaveBeenCalled(), slow);
  await waitFor(() => expect(session.user.phone).toBe('+919812345678'), slow);
});

it('saves the profile and shows a taken username next to its field', async () => {
  const navigation = await open(EditProfileScreen);
  await type('profile-username', 'shop_dev');
  await press('profile-save');
  expect(await screen.findByText('This username is taken. Choose another one.', {}, slow)).toBeTruthy();
  await type('profile-name', 'Ravi Kumar');
  await type('profile-username', 'ravi_k');
  await press('profile-save');
  await waitFor(() => expect(navigation.goBack).toHaveBeenCalled(), slow);
  await waitFor(() => expect(session.user).toMatchObject({ fullName: 'Ravi Kumar', username: 'ravi_k' }), slow);
});

it('changes the password only with the right current one', async () => {
  const navigation = await open(AccountPasswordScreen);
  await type('password-current', 'Wrong1234');
  await type('password-new', 'Another1pass');
  await type('password-confirm', 'Another1pass');
  await press('password-save');
  expect(await screen.findByText('Your current password is incorrect.', {}, slow)).toBeTruthy();
  await type('password-current', DEV_PASSWORD);
  await press('password-save');
  await waitFor(() => expect(navigation.goBack).toHaveBeenCalled(), slow);
});

it('deletes the account after the code and signs out', async () => {
  await open(DeleteAccountScreen);
  await press('delete-send-code');
  await screen.findByTestId('phone-otp-input', {}, slow);
  await type('phone-otp-input', sentCode());
  await press('delete-confirm');
  await waitFor(() => expect(session.status).toBe('anonymous'), slow);
  expect((await storage.getTokens()).accessToken).toBeFalsy();
  await expect(userService.getMe()).rejects.toMatchObject({ status: 401 });
});

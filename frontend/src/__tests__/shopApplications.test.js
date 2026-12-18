// Shop applications (no applicant credentials) → admin review → username + temporary password →
// forced password change. Runs through the services → apiClient → dev mock (draft contract).
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as admin from '../services/adminService';
import * as shop from '../services/shopService';
import * as stores from '../services/storeService';
import { load, resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { ToastProvider } from '../components/common';
import { selectNavigator, STATUS } from '../navigation/selectNavigator';
import ShopkeeperRegisterScreen from '../screens/auth/ShopkeeperRegisterScreen';
import { suggestUsername } from '../screens/admin/AdminApplicationScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.setTimeout(60000);

let sms = [];
beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
  sms = [];
  jest.spyOn(console, 'log').mockImplementation((msg) => sms.push(String(msg)));
});
afterEach(() => jest.restoreAllMocks());

const lastCode = () => {
  const hit = [...sms].reverse().find((m) => /\[DEV MOCK SMS\].*code for/.test(m));
  return /(\d{6})$/.exec(hit)[1];
};
const asAdmin = async () => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier: 'admin_dev', password: DEV_PASSWORD });
};

// ~180 m north-east of the dev area centre.
const APPLICATION = {
  fullName: 'Ravi Kumar',
  phone: '+919876512345',
  email: 'ravi@example.com',
  store: { name: 'Ravi Kirana', categories: ['grocery'], addressLine1: '4-2-11, Main Road', area: 'Ameerpet', state: 'Telangana', city: 'Hyderabad', pincode: '500016', latitude: DEV_AREA.latitude + 0.0012, longitude: DEV_AREA.longitude + 0.0012, serviceRadiusMetres: 500 },
  business: { fssai: '12345678901234' },
};

/** Submits + verifies the OTP. Returns { application, statusToken }. */
async function apply(overrides = {}) {
  const otp = await shop.submitApplication({ ...APPLICATION, ...overrides, store: { ...APPLICATION.store, ...(overrides.store || {}) } });
  expect(otp).toMatchObject({ sent: true, applicationReference: expect.stringMatching(/^AMS-/) });
  return auth.verifyOtp(otp.verificationId, lastCode());
}

describe('applying (no username / password)', () => {
  it('validates, ignores any credentials sent, and only reaches the admin after the OTP', async () => {
    await expect(shop.submitApplication({ ...APPLICATION, store: { ...APPLICATION.store, latitude: undefined, pincode: '12' } })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      fieldErrors: { storeLocation: expect.any(String), pincode: expect.any(String) },
    });
    // Admin cap defaults to 1 km: 2 km is refused, 1 km is fine.
    await expect(shop.submitApplication({ ...APPLICATION, store: { ...APPLICATION.store, serviceRadiusMetres: 2000 } })).rejects.toMatchObject({ fieldErrors: { serviceRadius: expect.any(String) } });
    const opts = await shop.getServiceRangeOptions();
    expect(opts.maxMetres).toBe(1000);
    expect(opts.options.filter((o) => o.allowed).map((o) => o.metres)).toEqual([100, 200, 300, 400, 500, 750, 1000]);

    const otp = await shop.submitApplication({ ...APPLICATION, username: 'hacker', password: 'Secret123' });
    await asAdmin();
    expect((await admin.getApplications({ type: 'store', status: 'open' })).items.map((a) => a.store.name)).not.toContain('Ravi Kirana'); // number not verified yet
    await auth.logout();

    const res = await auth.verifyOtp(otp.verificationId, lastCode());
    expect(res.accessToken).toBeUndefined(); // no session: applicants have no account yet
    expect(res.application).toMatchObject({ status: 'pending', store: { name: 'Ravi Kirana', serviceRadiusMetres: 500 }, username: null });
    const db = await load();
    expect(db.users.some((u) => u.phone === APPLICATION.phone || u.username === 'hacker')).toBe(false);

    await expect(shop.submitApplication(APPLICATION)).rejects.toMatchObject({ code: 'APPLICATION_EXISTS' });
  });

  it('status can be read again only after an OTP to the same number', async () => {
    await apply();
    const otp = await shop.lookupApplicationStatus(APPLICATION.phone);
    const res = await auth.verifyOtp(otp.verificationId, lastCode());
    expect(res.application.status).toBe('pending');
    expect((await shop.getApplicationStatus(res.statusToken)).reference).toBe(res.application.reference);
    await expect(shop.getApplicationStatus('ast_forged')).rejects.toMatchObject({ code: 'STATUS_TOKEN_EXPIRED' });

    const other = await shop.lookupApplicationStatus('+919000011111'); // same response shape for unknown numbers
    expect(other).toMatchObject({ sent: true });
    expect((await auth.verifyOtp(other.verificationId, lastCode())).application).toBeNull();
  });
});

describe('admin review → approval → first login', () => {
  it('review, request info, reply, approve with a unique username, temporary password, forced change', async () => {
    const { statusToken } = await apply();
    await asAdmin();
    let [row] = (await admin.getApplications({ type: 'store', status: 'new' })).items.filter((a) => a.store.name === 'Ravi Kirana');
    expect(row).toMatchObject({ status: 'pending', isNew: true });
    const detail = await admin.getApplication(row.id);
    expect(detail).toMatchObject({ applicant: { phone: APPLICATION.phone, email: 'ravi@example.com' }, store: { serviceRadiusMetres: 500, pincode: '500016' }, business: { fssai: '12345678901234' } });
    expect((await admin.getApplications({ type: 'store', status: 'new' })).items.some((a) => a.id === row.id)).toBe(false); // opened → no longer new

    expect((await admin.startReview(row.id)).status).toBe('under_review');
    await expect(admin.requestMoreInfo(row.id, 'pls')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await admin.requestMoreInfo(row.id, 'Please share your shop front photo.');
    expect(sms.some((m) => m.includes('needs more information'))).toBe(true);

    await auth.logout();
    const mine = await shop.getApplicationStatus(statusToken);
    expect(mine).toMatchObject({ status: 'under_review', infoRequest: { message: 'Please share your shop front photo.' } });
    expect((await shop.respondToInfoRequest(statusToken, 'Will bring it to the office tomorrow.')).infoRequest).toBeNull();

    await asAdmin();
    expect((await admin.getApplication(row.id)).infoRequests[0].response).toBe('Will bring it to the office tomorrow.');
    await expect(admin.approveApplication(row.id, { username: 'shop_dev' })).rejects.toMatchObject({ code: 'USERNAME_TAKEN' }); // duplicate
    await expect(admin.approveApplication(row.id, { username: '9bad' })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(await admin.checkUsername('ravikirana')).toMatchObject({ available: true });
    const { application, credentials } = await admin.approveApplication(row.id, { username: 'ravikirana' });
    expect(application).toMatchObject({ status: 'approved', account: { username: 'ravikirana', mustChangePassword: true } });
    expect(credentials).toMatchObject({ username: 'ravikirana', channel: 'sms', sentTo: expect.stringContaining('•') });
    expect(credentials.temporaryPassword).toMatch(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{12}$/);
    const temp = credentials.temporaryPassword;

    // The password is never stored or returned again.
    const db = await load();
    expect(JSON.stringify(db.users)).not.toContain(temp);
    expect(JSON.stringify(await admin.getApplication(row.id))).not.toContain(temp);
    expect(JSON.stringify(await admin.getUser(application.account.id))).not.toContain(temp);
    expect(sms.some((m) => m.includes('ravikirana') && m.includes(temp))).toBe(true); // sent to the applicant

    await auth.logout();
    expect(await shop.getApplicationStatus(statusToken)).toMatchObject({ status: 'approved', username: 'ravikirana' });
    expect(JSON.stringify(await shop.getApplicationStatus(statusToken))).not.toContain(temp);

    const session = await auth.login({ identifier: 'ravikirana', password: temp });
    expect(session.user).toMatchObject({ role: 'shopkeeper', approvalStatus: 'approved', mustChangePassword: true });
    expect(selectNavigator({ status: STATUS.AUTHENTICATED, role: 'shopkeeper', user: session.user })).toBe('changePassword');
    await expect(shop.getDashboard()).rejects.toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
    await expect(auth.changePassword({ currentPassword: 'wrong', newPassword: 'MyShop2026' })).rejects.toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });
    const changed = await auth.changePassword({ currentPassword: temp, newPassword: 'MyShop2026' });
    expect(changed.user.mustChangePassword).toBe(false);
    expect(selectNavigator({ status: STATUS.AUTHENTICATED, role: 'shopkeeper', user: changed.user })).toBe('shopkeeper');
    expect((await shop.getDashboard()).store).toMatchObject({ name: 'Ravi Kirana', isOpen: false });

    await auth.logout();
    await expect(auth.login({ identifier: 'ravikirana', password: temp })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await auth.login({ identifier: 'ravikirana', password: 'MyShop2026' });

    // The new store is in the catalogue for nearby customers (it opens when the shop opens it).
    await auth.logout();
    await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
    expect((await stores.getNearbyStores(DEV_AREA, {}, { pageSize: 50 })).items.map((s) => s.name)).toContain('Ravi Kirana');
  });

  it('reset access issues a new temporary password and signs the shopkeeper out; suspend shows as SUSPENDED', async () => {
    const { statusToken } = await apply();
    await asAdmin();
    const [row] = (await admin.getApplications({ type: 'store', status: 'pending' })).items.filter((a) => a.store.name === 'Ravi Kirana');
    const first = (await admin.approveApplication(row.id, { username: 'ravikirana' })).credentials.temporaryPassword;
    const userId = (await admin.getApplication(row.id)).account.id;

    const reset = await admin.resetAccess(userId);
    expect(reset.credentials.temporaryPassword).not.toBe(first);
    await auth.logout();
    await expect(auth.login({ identifier: 'ravikirana', password: first })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect((await auth.login({ identifier: 'ravikirana', password: reset.credentials.temporaryPassword })).user.mustChangePassword).toBe(true);

    await asAdmin();
    await admin.setSuspended(userId, true, 'Documents expired');
    expect((await admin.getApplications({ type: 'store', status: 'suspended' })).items.map((a) => a.id)).toContain(row.id);
    await expect(admin.resetAccess(userId)).resolves.toBeTruthy(); // admin may still reset; login stays blocked
    await auth.logout();
    expect((await shop.getApplicationStatus(statusToken)).status).toBe('suspended');
    const db = await load();
    const temp = 'x'; // any password: suspended accounts can't log in
    await expect(auth.login({ identifier: 'ravikirana', password: temp })).rejects.toBeTruthy();
    expect(db.users.find((u) => u.username === 'ravikirana').suspended).toBe(true);

    await asAdmin();
    await admin.setSuspended(userId, false);
    expect((await admin.getApplications({ type: 'store', status: 'approved' })).items.map((a) => a.id)).toContain(row.id);
  });

  it('rejection needs a reason the applicant sees; only admins can decide', async () => {
    const { statusToken } = await apply();
    await auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
    await expect(admin.getApplications({ type: 'store' })).rejects.toMatchObject({ status: 403 });
    await asAdmin();
    const [row] = (await admin.getApplications({ type: 'store', status: 'pending' })).items.filter((a) => a.store.name === 'Ravi Kirana');
    await auth.logout();
    await auth.login({ identifier: 'shop_dev', password: DEV_PASSWORD });
    await expect(admin.approveApplication(row.id, { username: 'selfapproved' })).rejects.toMatchObject({ status: 403 });
    await asAdmin();
    await admin.rejectApplication(row.id, 'Store is outside our service area');
    await expect(admin.approveApplication(row.id, { username: 'ravikirana' })).rejects.toMatchObject({ code: 'ALREADY_DECIDED' });
    await auth.logout();
    expect(await shop.getApplicationStatus(statusToken)).toMatchObject({ status: 'rejected', rejectionReason: 'Store is outside our service area' });
  });

  it('the admin can change the service-range cap', async () => {
    await asAdmin();
    await expect(admin.updateSettings({ maxServiceRadiusMetres: 1234 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect((await admin.updateSettings({ maxServiceRadiusMetres: 2000 })).maxServiceRadiusMetres).toBe(2000);
    await auth.logout();
    expect((await shop.getServiceRangeOptions()).options.filter((o) => o.allowed).map((o) => o.metres)).toContain(2000);
  });
});

describe('helpers and screens', () => {
  it('suggests a valid username from the store name', () => {
    expect(suggestUsername('Sri Lakshmi Kirana')).toBe('srilakshmikirana');
    expect(suggestUsername('24x7 Mart & Co')).toBe('x7martco');
    expect(suggestUsername('')).toBe('store');
  });

  it('the registration form has no username / password fields and offers the service ranges', async () => {
    const providers = ({ children }) => (
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <LanguageProvider>
            <AuthProvider>
              <LocationProvider>
                <ToastProvider>{children}</ToastProvider>
              </LocationProvider>
            </AuthProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    );
    const navigate = jest.fn();
    await render(<ShopkeeperRegisterScreen navigation={{ navigate }} />, { wrapper: providers });
    expect(await screen.findByTestId('shopreg-range-500', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByTestId('shopreg-username')).toBeNull();
    expect(screen.queryByTestId('shopreg-password')).toBeNull();
    expect(screen.queryByTestId('shopreg-confirm')).toBeNull();
    expect(screen.getByTestId('shopreg-range-2000').props.accessibilityState).toMatchObject({ disabled: true }); // above the 1 km cap
    expect(screen.getByText('Submit application')).toBeTruthy();
    fireEvent.press(screen.getByTestId('shopreg-check-status'));
    expect(navigate).toHaveBeenCalledWith('ShopApplicationStatus');
  });
});

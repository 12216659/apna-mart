// Customer account through the app's own services: profile, phone, password, deletion, support, rating.
// Runs against the mock (npm test) and the real backend (npm run test:backend).
import * as auth from '../services/authService';
import * as orders from '../services/orderService';
import * as support from '../services/supportService';
import * as userService from '../services/userService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_PASSWORD } from '../services/devMocks/seed';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.setTimeout(60000);

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const NEW_PHONE = '+919812345678';
const login = () => auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });

/** Runs `send` and returns { verificationId, code } as the SMS would show it. */
async function withCode(send) {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const { verificationId } = await send();
    const line = log.mock.calls.map((c) => String(c[0])).reverse().find((l) => / code for /.test(l));
    return { verificationId, code: /: (\d{6})$/.exec(line)[1] };
  } finally {
    log.mockRestore();
  }
}

beforeEach(async () => {
  await resetMockDb();
  await login();
});

it('saves the name, username and photo', async () => {
  expect(await userService.updateProfile({ fullName: 'Ravi Kumar', username: 'ravi_k' })).toMatchObject({ fullName: 'Ravi Kumar', username: 'ravi_k', hasPassword: true });
  await expect(userService.updateProfile({ username: 'ravi_two' })).rejects.toMatchObject({ code: 'USERNAME_CHANGE_TOO_SOON' });
  await expect(userService.updateProfile({ fullName: 'R' })).rejects.toMatchObject({ fieldErrors: { fullName: expect.any(String) } });
  expect((await userService.uploadAvatar({ base64: PNG, contentType: 'image/png' })).avatarUrl).toBeTruthy();
  expect((await userService.removeAvatar()).avatarUrl).toBeNull();
  expect((await userService.getMe()).fullName).toBe('Ravi Kumar');
});

it('moves to a new mobile number with its code and stays signed in', async () => {
  const proof = await withCode(() => userService.requestPhoneChange(NEW_PHONE));
  await expect(auth.verifyOtp(proof.verificationId, proof.code)).rejects.toMatchObject({ code: 'VERIFICATION_EXPIRED' });
  expect((await userService.confirmPhoneChange(proof)).user.phone).toBe(NEW_PHONE);
  expect((await userService.getMe()).phone).toBe(NEW_PHONE);
  const taken = await withCode(() => userService.requestPhoneChange('+919000000002'));
  await expect(userService.confirmPhoneChange(taken)).rejects.toMatchObject({ code: 'PHONE_EXISTS' });
});

it('sets a first password on an account made with a phone code', async () => {
  await expect(userService.setFirstPassword({ newPassword: 'Another1pass' })).rejects.toMatchObject({ code: 'PASSWORD_EXISTS' });
  const signUp = await withCode(() => auth.requestPhoneOtp(NEW_PHONE, 'register'));
  const { user } = await auth.registerWithOtp({ fullName: 'Asha Rao', username: 'asha_r', phone: NEW_PHONE, acceptedTerms: true, ...signUp });
  expect(user.hasPassword).toBe(false);
  const proof = await withCode(() => userService.requestAccountCode('set_password'));
  expect((await userService.setFirstPassword({ newPassword: 'Another1pass', ...proof })).user.hasPassword).toBe(true);
  expect((await auth.login({ identifier: 'asha_r', password: 'Another1pass' })).user.username).toBe('asha_r');
});

it('deletes the account with a code; the old log-in stops working', async () => {
  const proof = await withCode(() => userService.requestAccountCode('delete_account'));
  expect(await userService.deleteAccount(proof)).toEqual({ deleted: true });
  await expect(userService.getMe()).rejects.toMatchObject({ status: 401 });
  await expect(login()).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
});

it('sends a support request and lists it', async () => {
  expect(await support.getSupport()).toEqual({ phone: null, email: null, hours: null });
  await expect(support.sendRequest({ topic: 'other', message: 'short' })).rejects.toMatchObject({ fieldErrors: { message: expect.any(String) } });
  const sent = await support.sendRequest({ topic: 'feedback', message: 'The app works well for me.' });
  expect((await support.getRequests()).items).toEqual([expect.objectContaining({ reference: sent.reference, status: 'open', topic: 'feedback' })]);
});

it('refuses a rating for an order that is not theirs', async () => {
  await expect(orders.rateOrder('ord_missing', 5)).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

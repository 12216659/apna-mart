// End-to-end auth flows through authService → apiClient → dev mock backend (draft contract).
// Verifies the client handles each documented response, and that tokens land in SecureStore.

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));

const SecureStore = require('expo-secure-store');
const auth = require('../services/authService');
const { getMe } = require('../services/userService');
const { resetMockDb, setCheckCodes } = require('../services/devMocks/mockAuth');
const { DEV_PASSWORD } = require('../services/devMocks/seed');

let smsCodes = [];
beforeEach(async () => {
  setCheckCodes(true);
  await resetMockDb();
  SecureStore.__store.clear();
  smsCodes = [];
  jest.spyOn(console, 'log').mockImplementation((msg) => {
    const m = /\[DEV MOCK SMS\].*: (\d{6})$/.exec(String(msg));
    if (m) smsCodes.push(m[1]);
  });
});
afterEach(() => jest.restoreAllMocks());

const lastCode = () => smsCodes[smsCodes.length - 1];
const newUser = { fullName: 'Asha Rao', username: 'asha_r', phone: '+919811122233', password: 'secret12' };

describe('while phone codes are not checked (the default for now)', () => {
  beforeEach(() => setCheckCodes(false));
  const wrong = () => (lastCode() === '111111' ? '222222' : '111111');

  it('any 6 digits log a customer in; fewer digits do not', async () => {
    const otp = await auth.requestPhoneOtp('+919000000001', 'phone_login');
    await expect(auth.verifyOtp(otp.verificationId, '12')).rejects.toMatchObject({ code: 'OTP_INVALID' });
    expect((await auth.verifyOtp(otp.verificationId, wrong())).user.role).toBe('customer');
  });

  it('an admin number still needs the real code', async () => {
    const otp = await auth.requestPhoneOtp('+919000000005', 'phone_login');
    await expect(auth.verifyOtp(otp.verificationId, wrong())).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });
});

describe('signup → OTP → session', () => {
  it('registers, never returns the code, verifies and stores tokens', async () => {
    const otp = await auth.register(newUser);
    expect(otp).toMatchObject({ sent: true, phoneMasked: '+91 98•••••233', resendAfter: 30 });
    expect(JSON.stringify(otp)).not.toContain(lastCode()); // code only goes to the "SMS" channel

    const data = await auth.verifyOtp(otp.verificationId, lastCode());
    expect(data.user).toMatchObject({ username: 'asha_r', role: 'customer', phoneVerified: true });
    expect(SecureStore.__store.get('am.accessToken')).toBe(data.accessToken);
    expect(await getMe()).toMatchObject({ username: 'asha_r' });
  });

  it('reports a taken username and an existing phone as field errors', async () => {
    await expect(auth.register({ ...newUser, username: 'customer_dev' })).rejects.toMatchObject({
      code: 'USERNAME_TAKEN',
      fieldErrors: { username: 'Username already taken. Please choose another username.' },
    });
    await expect(auth.register({ ...newUser, phone: '+919000000001' })).rejects.toMatchObject({
      code: 'PHONE_EXISTS',
      fieldErrors: { phone: 'You already have an account with this mobile number. Please login instead.' },
    });
  });

  it('counts down attempts on wrong codes, then locks', async () => {
    const otp = await auth.register(newUser);
    const wrong = lastCode() === '111111' ? '222222' : '111111';
    await expect(auth.verifyOtp(otp.verificationId, wrong)).rejects.toMatchObject({ code: 'OTP_INVALID', details: { attemptsLeft: 4 } });
    for (let i = 0; i < 3; i += 1) await auth.verifyOtp(otp.verificationId, wrong).catch(() => {});
    await expect(auth.verifyOtp(otp.verificationId, wrong)).rejects.toMatchObject({ code: 'OTP_ATTEMPTS_EXCEEDED' });
    await expect(auth.verifyOtp(otp.verificationId, lastCode())).rejects.toMatchObject({ code: 'OTP_ATTEMPTS_EXCEEDED' });
  });

  it('refuses an early resend with retryAfter', async () => {
    const otp = await auth.register(newUser);
    await expect(auth.resendOtp(otp.verificationId)).rejects.toMatchObject({ code: 'OTP_RESEND_TOO_SOON', status: 429 });
  });
});

describe('login', () => {
  it('logs in a seed user by username or phone', async () => {
    expect((await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD })).user.role).toBe('customer');
    expect((await auth.login({ identifier: '+919000000005', password: DEV_PASSWORD })).user.role).toBe('admin');
  });

  it('rejects wrong credentials without saying which part was wrong', async () => {
    await expect(auth.login({ identifier: 'customer_dev', password: 'nope' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', status: 401 });
    await expect(auth.login({ identifier: 'ghost', password: DEV_PASSWORD })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('asks unverified users to verify their phone (new code sent)', async () => {
    await auth.register(newUser);
    const before = smsCodes.length;
    await expect(auth.login({ identifier: 'asha_r', password: newUser.password })).rejects.toMatchObject({
      code: 'PHONE_NOT_VERIFIED',
      details: { sent: true },
    });
    expect(smsCodes.length).toBe(before + 1);
  });

  it('logout clears local tokens even if the server call fails', async () => {
    await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
    await auth.logout();
    expect(SecureStore.__store.get('am.accessToken')).toBeUndefined();
  });
});

describe('forgot → OTP → reset', () => {
  it('resets the password and the old one stops working', async () => {
    const otp = await auth.forgotPassword('+919000000001');
    const { resetToken } = await auth.verifyOtp(otp.verificationId, lastCode());
    expect(resetToken).toBeTruthy();
    expect(SecureStore.__store.get('am.accessToken')).toBeUndefined(); // reset does not log in

    await auth.resetPassword({ resetToken, newPassword: 'brandnew9' });
    await expect(auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect((await auth.login({ identifier: 'customer_dev', password: 'brandnew9' })).user.username).toBe('customer_dev');
  });

  it('answers the same way for unknown numbers (no account enumeration)', async () => {
    const known = await auth.forgotPassword('+919000000001');
    const unknown = await auth.forgotPassword('+919999999999');
    expect(Object.keys(unknown).sort()).toEqual(Object.keys(known).sort());
    expect(unknown.sent).toBe(true);
  });
});

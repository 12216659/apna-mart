// /auth – shapes per docs/API_CONTRACT_DRAFT.md (to be replaced by the backend's API_CONTRACT.md).
// Pure async functions: no UI, no state. Token persistence happens here so callers can't forget it.
import api from './apiClient';
import * as storage from './storageService';

const unwrap = (res) => res?.data ?? res;
const noAuth = { auth: false };

export async function persistSession(data) {
  if (!data?.accessToken) throw new Error('Auth response missing accessToken');
  await storage.setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
  return data;
}

export async function checkUsername(username, { signal } = {}) {
  return unwrap(await api.get('/auth/username-available', { query: { username }, auth: false, signal }));
}

/** Creates the account and sends a signup OTP. Returns the OTP object. */
export async function register({ fullName, username, phone, password }) {
  return unwrap(await api.post('/auth/register', { fullName, username, phone, password }, noAuth));
}

/** Sends a code to a phone before sign-up ('register') or log-in ('phone_login'). */
export async function requestPhoneOtp(phone, purpose) {
  return unwrap(await api.post('/auth/otp/request', { phone, purpose }, noAuth));
}

/** Creates the account with a verified phone and signs in (one call, so a code is never half-used). */
export async function registerWithOtp({ fullName, username, phone, acceptedTerms, verificationId, code }) {
  return persistSession(unwrap(await api.post('/auth/register', { fullName, username, phone, acceptedTerms, verificationId, code }, noAuth)));
}

export async function resendOtp(verificationId) {
  return unwrap(await api.post('/auth/otp/resend', { verificationId }, noAuth));
}

/** signup/login purpose → stores tokens and returns { user }. reset purpose → returns { resetToken }. */
export async function verifyOtp(verificationId, code) {
  const data = unwrap(await api.post('/auth/otp/verify', { verificationId, code }, noAuth));
  if (data?.accessToken) await persistSession(data);
  return data;
}

export async function login({ identifier, password }) {
  return persistSession(unwrap(await api.post('/auth/login', { identifier, password }, noAuth)));
}

export async function loginWithGoogle(idToken) {
  return persistSession(unwrap(await api.post('/auth/google', { idToken }, noAuth)));
}

export async function forgotPassword(phone) {
  return unwrap(await api.post('/auth/password/forgot', { phone }, noAuth));
}

export async function resetPassword({ resetToken, newPassword }) {
  return unwrap(await api.post('/auth/password/reset', { resetToken, newPassword }, noAuth));
}

/** Signed-in password change (forced after a temporary password). Rotates the session tokens. */
export async function changePassword({ currentPassword, newPassword }) {
  return persistSession(unwrap(await api.post('/auth/password/change', { currentPassword, newPassword })));
}

/** Best-effort server logout; local tokens are always cleared. */
export async function logout() {
  const { refreshToken } = await storage.getTokens();
  try {
    if (refreshToken) await api.post('/auth/logout', { refreshToken }, noAuth);
  } catch {
    // Offline or server error: the session is still ended on this device.
  } finally {
    await storage.clearTokens();
  }
}

// /users/me – the signed-in person's own account.
import api from './apiClient';
import { persistSession } from './authService';

const unwrap = (res) => res?.data ?? res;

export async function getMe({ signal } = {}) {
  return unwrap(await api.get('/users/me', { signal }));
}

// These return the updated user.
export const updateProfile = async ({ fullName, username }) => unwrap(await api.patch('/users/me', { fullName, username }));
export const uploadAvatar = async ({ base64, contentType }) => unwrap(await api.post('/users/me/avatar', { base64, contentType }));
export const removeAvatar = async () => unwrap(await api.delete('/users/me/avatar'));

// Codes by SMS → OTP object. `purpose`: 'set_password' | 'delete_account'.
export const requestAccountCode = async (purpose) => unwrap(await api.post('/users/me/code', { purpose }));
export const requestPhoneChange = async (phone) => unwrap(await api.post('/users/me/phone', { phone }));

// Both sign out every other device and give this one new tokens → { user }.
export const confirmPhoneChange = async ({ verificationId, code }) => persistSession(unwrap(await api.post('/users/me/phone/confirm', { verificationId, code })));
export const setFirstPassword = async ({ newPassword, verificationId, code }) => persistSession(unwrap(await api.post('/users/me/password', { newPassword, verificationId, code })));

export const deleteAccount = async ({ verificationId, code }) => unwrap(await api.post('/users/me/delete', { verificationId, code }));

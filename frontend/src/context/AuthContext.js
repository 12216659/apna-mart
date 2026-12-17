// Session state. Tokens live only in SecureStore (storageService); this context keeps user + role.
// Screens call these actions; they call authService (which persists tokens) and update state.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import env from '../config/env';
import { ROLES, STORAGE_KEYS } from '../config/constants';
import * as storage from '../services/storageService';
import { ApiError, ERROR_CODES, setSessionExpiredHandler } from '../services/apiClient';
import { getMe } from '../services/userService';
import * as authService from '../services/authService';
import { forgetDevice } from '../services/notificationService';
import { STATUS } from '../navigation/selectNavigator';

export const AUTH_STATUS = STATUS;

const VALID_ROLES = new Set(Object.values(ROLES));
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [status, setStatus] = useState(AUTH_STATUS.BOOTING);
  const [user, setUser] = useState(null);
  const [onboarded, setOnboarded] = useState(false);
  const [restoreError, setRestoreError] = useState(null);
  const [devPreviewRole, setDevPreviewRole] = useState(null);
  // In-memory only (never persisted, never put in route params/URLs).
  const [pendingVerification, setPendingVerificationState] = useState(null); // OTP object + purpose
  const [resetToken, setResetToken] = useState(null);
  // Shop applicant (not signed in): { application, statusToken } after an OTP; memory only.
  const [applicationAccess, setApplicationAccess] = useState(null);
  const restoring = useRef(false);

  const logout = useCallback(async () => {
    await forgetDevice(); // F11: while the session is still valid
    await authService.logout();
    setUser(null);
    setDevPreviewRole(null);
    setStatus(AUTH_STATUS.ANONYMOUS);
  }, []);

  // Reads tokens, then validates them with the backend. Only sets state after the first await,
  // so it is safe to start from an effect.
  const runRestore = useCallback(async () => {
    if (restoring.current) return;
    restoring.current = true;
    try {
      const wasOnboarded = Boolean(await storage.getJSON(STORAGE_KEYS.ONBOARDED, false));
      setOnboarded(wasOnboarded);
      const { accessToken, refreshToken } = await storage.getTokens();
      if (!accessToken && !refreshToken) {
        setStatus(AUTH_STATUS.ANONYMOUS);
        return;
      }
      const me = await getMe();
      if (!VALID_ROLES.has(me?.role)) {
        await logout();
        return;
      }
      setUser(me);
      setStatus(AUTH_STATUS.AUTHENTICATED);
    } catch (e) {
      if (e instanceof ApiError && (e.code === ERROR_CODES.UNAUTHORIZED || e.status === 401)) {
        await logout();
      } else {
        setRestoreError(e);
        setStatus(AUTH_STATUS.RESTORE_FAILED);
      }
    } finally {
      restoring.current = false;
    }
  }, [logout]);

  /** Retry from the Splash error state. */
  const restore = useCallback(() => {
    setRestoreError(null);
    setStatus(AUTH_STATUS.BOOTING);
    return runRestore();
  }, [runRestore]);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setStatus(AUTH_STATUS.ANONYMOUS);
    });
    // Restore reads SecureStore/the API (external systems) – start it as an async callback.
    Promise.resolve().then(runRestore);
    return () => setSessionExpiredHandler(null);
  }, [runRestore]);

  /** Accepts a user from login/OTP/Google and routes by role. Unknown roles are rejected. */
  const startSession = useCallback(
    async (nextUser) => {
      if (!VALID_ROLES.has(nextUser?.role)) {
        await logout();
        throw new ApiError({ code: ERROR_CODES.FORBIDDEN });
      }
      setUser(nextUser);
      setDevPreviewRole(null);
      setStatus(AUTH_STATUS.AUTHENTICATED);
      return nextUser;
    },
    [logout]
  );

  const signIn = useCallback(async ({ identifier, password }) => {
    const data = await authService.login({ identifier, password });
    return startSession(data.user);
  }, [startSession]);

  const signInWithGoogle = useCallback(async (idToken) => {
    const data = await authService.loginWithGoogle(idToken);
    return startSession(data.user);
  }, [startSession]);

  /** Verifies an OTP. Signup/login purposes start the session; reset returns { resetToken }. */
  const verifyOtp = useCallback(async (verificationId, code) => {
    const data = await authService.verifyOtp(verificationId, code);
    setPendingVerificationState(null);
    if (data?.resetToken) setResetToken(data.resetToken);
    if (data && 'statusToken' in data) setApplicationAccess({ application: data.application, statusToken: data.statusToken });
    if (data?.user) await startSession(data.user);
    return data;
  }, [startSession]);

  /** Sign-up with a phone OTP: creates the account and starts the session. */
  const signUpWithOtp = useCallback(
    async (fields) => {
      const data = await authService.registerWithOtp(fields);
      return startSession(data.user);
    },
    [startSession]
  );

  const setPendingVerification = useCallback((otp, purpose) => {
    setPendingVerificationState(otp ? { ...otp, purpose, receivedAt: Date.now() } : null);
  }, []);

  /** Forced first-login change (temporary password) – the new tokens are stored by authService. */
  const changePassword = useCallback(
    async (fields) => {
      const data = await authService.changePassword(fields);
      return startSession(data.user);
    },
    [startSession]
  );

  /** The signed-in user changed their own details (the backend returned the new version). */
  const updateUser = useCallback((next) => setUser((current) => (current && next?.id === current.id ? next : current)), []);

  /** The backend has already ended every session; only this device is left to clear. */
  const accountDeleted = useCallback(async () => {
    await storage.remove(STORAGE_KEYS.PUSH_TOKEN);
    await storage.clearTokens();
    setUser(null);
    setStatus(AUTH_STATUS.ANONYMOUS);
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await getMe();
    return startSession(me);
  }, [startSession]);

  const completeOnboarding = useCallback(async () => {
    await storage.setJSON(STORAGE_KEYS.ONBOARDED, true);
    setOnboarded(true);
  }, []);

  // DEV ONLY: lets us mount a role navigator without a backend to check layouts.
  // env.enableDevTools is false in every release build, so this is inert there.
  const previewRole = useCallback((role) => {
    if (!env.enableDevTools) return;
    setDevPreviewRole(VALID_ROLES.has(role) ? role : null);
  }, []);

  const role = user?.role ?? (env.enableDevTools ? devPreviewRole : null);

  const value = useMemo(
    () => ({
      status,
      user,
      role,
      isPreview: Boolean(!user && role),
      onboarded,
      restoreError,
      restore,
      logout,
      completeOnboarding,
      previewRole,
      signIn,
      signInWithGoogle,
      verifyOtp,
      refreshUser,
      updateUser,
      accountDeleted,
      register: authService.register,
      requestPhoneOtp: authService.requestPhoneOtp,
      signUpWithOtp,
      resendOtp: authService.resendOtp,
      forgotPassword: authService.forgotPassword,
      resetPassword: authService.resetPassword,
      checkUsername: authService.checkUsername,
      pendingVerification,
      setPendingVerification,
      resetToken,
      setResetToken,
      changePassword,
      applicationAccess,
      setApplicationAccess,
    }),
    [status, user, role, onboarded, restoreError, restore, logout, completeOnboarding, previewRole, signIn, signInWithGoogle, verifyOtp, signUpWithOtp, refreshUser, updateUser, accountDeleted, pendingVerification, setPendingVerification, resetToken, changePassword, applicationAccess]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

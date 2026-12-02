// Session state. Tokens live only in SecureStore (storageService); this context keeps user + role.
// Login/signup/OTP/Google actions are added in F2 via authService.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import env from '../config/env';
import { ROLES, STORAGE_KEYS } from '../config/constants';
import * as storage from '../services/storageService';
import { ApiError, ERROR_CODES, setSessionExpiredHandler } from '../services/apiClient';
import { getMe } from '../services/userService';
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
  const restoring = useRef(false);

  const logout = useCallback(async () => {
    await storage.clearTokens();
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
    }),
    [status, user, role, onboarded, restoreError, restore, logout, completeOnboarding, previewRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

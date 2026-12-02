// Pure routing decision (kept separate from RootNavigator so it can be unit-tested without
// loading native navigator code).
import { ROLES } from '../config/constants';

export const STATUS = Object.freeze({
  BOOTING: 'booting',
  ANONYMOUS: 'anonymous',
  AUTHENTICATED: 'authenticated',
  RESTORE_FAILED: 'restore_failed',
});

const KNOWN_ROLES = new Set(Object.values(ROLES));

/** Returns 'splash' | 'auth' | one of ROLES. Unknown roles never get a navigator. */
export function selectNavigator({ status, role, isPreview }) {
  if (status === STATUS.BOOTING || status === STATUS.RESTORE_FAILED) return 'splash';
  if ((status === STATUS.AUTHENTICATED || isPreview) && KNOWN_ROLES.has(role)) return role;
  return 'auth';
}

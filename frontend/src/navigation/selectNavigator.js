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
const NEEDS_APPROVAL = new Set([ROLES.SHOPKEEPER, ROLES.DELIVERY]);

/**
 * Returns 'splash' | 'auth' | 'changePassword' | 'pending' | one of ROLES.
 * - Unknown roles never get a navigator.
 * - Shopkeepers / delivery partners see 'pending' until approvalStatus === 'approved'.
 * - `splashDone` keeps the launch animation on screen until it finishes (cold start only).
 */
export function selectNavigator({ status, role, isPreview, user, splashDone = true }) {
  if (!splashDone || status === STATUS.BOOTING || status === STATUS.RESTORE_FAILED) return 'splash';
  if (isPreview && KNOWN_ROLES.has(role)) return role;
  if (status === STATUS.AUTHENTICATED && KNOWN_ROLES.has(role)) {
    // A temporary password (admin-issued) must be replaced before anything else is reachable.
    if (user?.mustChangePassword) return 'changePassword';
    if (NEEDS_APPROVAL.has(role) && user?.approvalStatus !== 'approved') return 'pending';
    return role;
  }
  return 'auth';
}

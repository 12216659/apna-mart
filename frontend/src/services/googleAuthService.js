// Google Sign-In adapter. Returns a Google ID token for POST /auth/google.
//
// NOT ACTIVE YET: Expo SDK 58 deprecates expo-auth-session's Google provider; the supported path is
// @react-native-google-signin/google-signin (native module → needs a development build) configured
// with your OAuth client IDs (GOOGLE_*_CLIENT_ID in .env). Until both exist, the app shows a clear
// "not set up yet" message instead of a broken button.
import env from '../config/env';
import { ApiError } from './apiClient';
import { ERROR_CODES } from '../config/errorCodes';

/** True once client IDs are set. The native sign-in module is added in the same change. */
export function hasGoogleClientIds() {
  const { androidClientId, iosClientId, webClientId } = env.google;
  return Boolean(webClientId && (androidClientId || iosClientId));
}

// Flip to `hasGoogleClientIds()` when @react-native-google-signin is installed and wired below.
export function isGoogleSignInConfigured() {
  return false;
}

export async function getGoogleIdToken() {
  throw new ApiError({ code: ERROR_CODES.NOT_CONFIGURED, message: 'GOOGLE_NOT_CONFIGURED' });
}

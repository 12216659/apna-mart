// Device location (expo-location) + geocoding adapter. No UI here.
import { Platform } from 'react-native';
import * as Location from 'expo-location';

import { reverseGeocode, searchPlaces, isGeocoderConfigured } from './geocoder';

export const PERMISSION = Object.freeze({ UNKNOWN: 'unknown', GRANTED: 'granted', DENIED: 'denied', BLOCKED: 'blocked' });

function mapPermission(res) {
  if (res?.status === 'granted') return PERMISSION.GRANTED;
  if (res?.status === 'denied') return res.canAskAgain === false ? PERMISSION.BLOCKED : PERMISSION.DENIED;
  return PERMISSION.UNKNOWN;
}

// Safari before iOS 16 can't be asked about permission: only its own location prompt tells.
const promptOnly = () => Platform.OS === 'web' && !globalThis.navigator?.permissions?.query && Boolean(globalThis.navigator?.geolocation);
let promptAnswer = PERMISSION.UNKNOWN;

function askByPrompt() {
  const REFUSED = 1; // GeolocationPositionError.PERMISSION_DENIED; other errors mean "allowed, but no position yet"
  return new Promise((resolve) => {
    const settle = (answer) => {
      promptAnswer = answer;
      resolve(answer);
    };
    globalThis.navigator.geolocation.getCurrentPosition(
      () => settle(PERMISSION.GRANTED),
      (e) => settle(e?.code === REFUSED ? PERMISSION.DENIED : PERMISSION.GRANTED)
    );
  });
}

export async function getPermission() {
  if (promptOnly()) return promptAnswer;
  return mapPermission(await Location.getForegroundPermissionsAsync());
}

export async function requestPermission() {
  if (promptOnly()) return askByPrompt();
  return mapPermission(await Location.requestForegroundPermissionsAsync());
}

export class LocationUnavailableError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'LocationUnavailableError';
    this.reason = reason; // 'services_off' | 'timeout' | 'unavailable'
  }
}

/** Current GPS position (balanced accuracy). Falls back to the last known fix if recent. */
export async function getCurrentPosition({ timeoutMs = 12000 } = {}) {
  const servicesOn = await Location.hasServicesEnabledAsync().catch(() => true);
  if (!servicesOn) throw new LocationUnavailableError('services_off');

  const fix = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new LocationUnavailableError('timeout')), timeoutMs));
  try {
    const pos = await Promise.race([fix, timeout]);
    return { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy };
  } catch (e) {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 }).catch(() => null);
    if (last) return { latitude: last.coords.latitude, longitude: last.coords.longitude, accuracy: last.coords.accuracy };
    throw e instanceof LocationUnavailableError ? e : new LocationUnavailableError('unavailable');
  }
}

/**
 * Foreground position updates (delivery partners while online, F8). Calls `onFix` with
 * { latitude, longitude, accuracy, at }. Returns a stop() function. Foreground only: background
 * tracking needs a development build with the background-location permission (F13).
 */
export async function watchPosition(onFix, { timeInterval = 15000, distanceInterval = 25 } = {}) {
  const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval, distanceInterval }, (pos) =>
    onFix({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy, at: new Date(pos.timestamp || Date.now()).toISOString() })
  );
  return () => sub?.remove?.();
}

export { reverseGeocode, searchPlaces, isGeocoderConfigured };

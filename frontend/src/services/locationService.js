// Device location (expo-location) + geocoding adapter. No UI here.
import * as Location from 'expo-location';

import { reverseGeocode, searchPlaces, isGeocoderConfigured } from './geocoder';

export const PERMISSION = Object.freeze({ UNKNOWN: 'unknown', GRANTED: 'granted', DENIED: 'denied', BLOCKED: 'blocked' });

function mapPermission(res) {
  if (res?.status === 'granted') return PERMISSION.GRANTED;
  if (res?.status === 'denied') return res.canAskAgain === false ? PERMISSION.BLOCKED : PERMISSION.DENIED;
  return PERMISSION.UNKNOWN;
}

export async function getPermission() {
  return mapPermission(await Location.getForegroundPermissionsAsync());
}

export async function requestPermission() {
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

export { reverseGeocode, searchPlaces, isGeocoderConfigured };

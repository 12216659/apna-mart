// Geocoding adapter (search + reverse geocode) for the provider configured in .env.
// Currently implements Photon (OpenStreetMap data). Add another provider by writing a
// `{ search, reverse }` pair that returns the same normalised Place shape.
//
// Place: { id, name, label, house, street, area, city, state, postalCode, latitude, longitude }
//
// NOTE: this calls an external service directly (not our backend). The query text and an
// approximate location bias are sent to that provider.
import { Platform } from 'react-native';

import env from '../config/env';
import { ApiError } from './apiClient';
import { ERROR_CODES } from '../config/errorCodes';

const INDIA_BBOX = '68.1,6.5,97.4,35.7'; // minLon,minLat,maxLon,maxLat
const TIMEOUT_MS = 8000;

// Public OSM services (e.g. photon.komoot.io) reject the default Android client user agent
// ("okhttp/x") with 403, so phones identify the app instead. Browsers don't allow setting
// User-Agent (and send their own), so it is only added on native. No personal data in it.
export const GEOCODER_USER_AGENT = 'ApnaMart/1.0 (React Native)';
export const geocoderHeaders = (os = Platform.OS) => (os === 'web' ? { Accept: 'application/json' } : { Accept: 'application/json', 'User-Agent': GEOCODER_USER_AGENT });

export const isGeocoderConfigured = () => Boolean(env.geocoderUrl);

async function getJson(url, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), TIMEOUT_MS);
  const onAbort = () => controller.abort('caller');
  signal?.addEventListener?.('abort', onAbort);
  try {
    const res = await fetch(url, { headers: geocoderHeaders(), signal: controller.signal });
    if (!res.ok) throw new ApiError({ code: res.status >= 500 ? ERROR_CODES.SERVER : ERROR_CODES.UNKNOWN, status: res.status });
    return await res.json();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (signal?.aborted) throw e;
    throw new ApiError({ code: controller.signal.reason === 'timeout' ? ERROR_CODES.TIMEOUT : ERROR_CODES.NETWORK });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

/** Photon GeoJSON feature → Place. Exported for tests. */
export function fromPhoton(feature) {
  const p = feature?.properties || {};
  const [longitude, latitude] = feature?.geometry?.coordinates || [];
  const area = p.district || p.locality || p.suburb || '';
  // county is often a sub-district (e.g. "Ameerpet mandal"), so it is not used as the city.
  const city = p.city || p.town || p.village || '';
  const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || area || city;
  const parts = [name, p.street && p.street !== name ? p.street : null, area && area !== name ? area : null, city, p.state, p.postcode];
  return {
    id: `${p.osm_type || 'X'}${p.osm_id || `${latitude},${longitude}`}`,
    name,
    label: [...new Set(parts.filter(Boolean))].join(', '),
    house: p.housenumber || '',
    street: p.street || '',
    area,
    city,
    state: p.state || '',
    postalCode: p.postcode || '',
    latitude,
    longitude,
  };
}

const photon = {
  async search(query, { near, signal } = {}) {
    const params = new URLSearchParams({ q: query, limit: '8', lang: 'en', bbox: INDIA_BBOX });
    if (near) {
      params.set('lat', String(near.latitude));
      params.set('lon', String(near.longitude));
    }
    const data = await getJson(`${env.geocoderUrl}/api/?${params}`, signal);
    return (data?.features || []).map(fromPhoton).filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  },
  async reverse({ latitude, longitude }, { signal } = {}) {
    const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude), lang: 'en', limit: '1' });
    const data = await getJson(`${env.geocoderUrl}/reverse?${params}`, signal);
    const first = data?.features?.[0];
    return first ? { ...fromPhoton(first), latitude, longitude } : null;
  },
};

const PROVIDERS = { photon };

function provider() {
  if (!isGeocoderConfigured()) throw new ApiError({ code: ERROR_CODES.NOT_CONFIGURED });
  const p = PROVIDERS[env.geocoderProvider];
  if (!p) throw new ApiError({ code: ERROR_CODES.NOT_CONFIGURED, message: `Unknown geocoder "${env.geocoderProvider}"` });
  return p;
}

export const searchPlaces = (query, opts) => provider().search(query, opts);
export const reverseGeocode = (coords, opts) => provider().reverse(coords, opts);

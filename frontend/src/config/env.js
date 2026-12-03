// The ONLY module that reads environment values. Everything else imports from here.
import Constants from 'expo-constants';

const extra = Constants.expoConfig?.extra ?? {};

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?)/i;

export function validateReleaseUrl(url) {
  if (!url) return 'is not set';
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return 'is not a valid URL';
  }
  if (parsed.protocol !== 'https:') return 'must use https';
  if (PRIVATE_HOST.test(parsed.hostname)) return 'must not point to localhost or a private network';
  return null;
}

const appEnv = extra.appEnv || 'development';
const isRelease = appEnv === 'staging' || appEnv === 'production';

const env = Object.freeze({
  appEnv,
  isRelease,
  apiUrl: (extra.apiUrl || '').replace(/\/+$/, ''),
  socketUrl: extra.socketUrl || '',
  mapStyleUrl: extra.mapStyleUrl || '',
  geocoderUrl: (extra.geocoderUrl || '').replace(/\/+$/, ''),
  geocoderProvider: extra.geocoderProvider || 'photon',
  routingUrl: extra.routingUrl || '',
  google: {
    androidClientId: extra.googleAndroidClientId || '',
    iosClientId: extra.googleIosClientId || '',
    webClientId: extra.googleWebClientId || '',
  },
  // Dev tools can never be on in a release build: both the build flag and __DEV__ must agree.
  enableDevTools: Boolean(__DEV__ && !isRelease && extra.enableDevTools),
  // Dev-only fake backend (docs/API_CONTRACT_DRAFT.md). Same triple guard as dev tools.
  useDevMocks: Boolean(__DEV__ && !isRelease && extra.enableDevMocks),
});

if (isRelease) {
  const apiProblem = validateReleaseUrl(env.apiUrl);
  if (apiProblem) throw new Error(`[env] API_URL ${apiProblem} in ${appEnv} builds.`);
}

export default env;

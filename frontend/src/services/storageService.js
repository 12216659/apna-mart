// Persistence adapter.
//  - Tokens: Expo SecureStore on iOS/Android. On web SecureStore does not exist, so tokens are kept
//    in the tab's sessionStorage: they survive a page load (iPhones reload tabs by themselves) and are gone
//    when the tab closes. An httpOnly refresh cookie from the backend would be safer still (docs Q7).
//  - Non-sensitive flags (onboarding, language, selected location): AsyncStorage.
// Never log values read from here.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { STORAGE_KEYS } from '../config/constants';

const isWeb = Platform.OS === 'web';
const memory = new Map(); // used when the browser refuses storage
const SENT_CODE_MS = 10 * 60_000;

function tabGet(key) {
  try {
    return globalThis.sessionStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function tabSet(key, value) {
  try {
    globalThis.sessionStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

function tabDelete(key) {
  memory.delete(key);
  try {
    globalThis.sessionStorage.removeItem(key);
  } catch {
    // nothing was stored
  }
}

async function secureGet(key) {
  if (isWeb) return tabGet(key);
  return SecureStore.getItemAsync(key);
}

async function secureSet(key, value) {
  if (isWeb) {
    tabSet(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}

async function secureDelete(key) {
  if (isWeb) {
    tabDelete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

/** Web: false when the browser refused to store the sign-in, so leaving this page would sign the person out. */
export const loginSurvivesPageLoad = () => isWeb && !memory.has(STORAGE_KEYS.ACCESS_TOKEN) && !memory.has(STORAGE_KEYS.REFRESH_TOKEN);

export async function getTokens() {
  const [accessToken, refreshToken] = await Promise.all([
    secureGet(STORAGE_KEYS.ACCESS_TOKEN),
    secureGet(STORAGE_KEYS.REFRESH_TOKEN),
  ]);
  return { accessToken, refreshToken };
}

export async function setTokens({ accessToken, refreshToken }) {
  if (accessToken) await secureSet(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
  if (refreshToken) await secureSet(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);
}

export async function clearTokens() {
  await Promise.all([secureDelete(STORAGE_KEYS.ACCESS_TOKEN), secureDelete(STORAGE_KEYS.REFRESH_TOKEN)]);
}

const sentCodeKey = (purpose) => `${STORAGE_KEYS.SENT_CODE}.${purpose}`;

/** Web: which code was sent (never the code itself), so reading the SMS can't lose the form. null forgets it. */
export function rememberSentCode(purpose, sent) {
  if (!isWeb) return;
  if (sent) tabSet(sentCodeKey(purpose), JSON.stringify({ sent, until: Date.now() + SENT_CODE_MS }));
  else tabDelete(sentCodeKey(purpose));
}

export function getSentCode(purpose) {
  if (!isWeb) return null;
  try {
    const saved = JSON.parse(tabGet(sentCodeKey(purpose)));
    return saved?.until > Date.now() ? saved.sent : null;
  } catch {
    return null;
  }
}

const SENSITIVE = new Set([STORAGE_KEYS.ACCESS_TOKEN, STORAGE_KEYS.REFRESH_TOKEN]);

function assertNotSensitive(key) {
  if (SENSITIVE.has(key)) throw new Error('Tokens must be stored with setTokens (SecureStore), not AsyncStorage.');
}

export async function getJSON(key, fallback = null) {
  assertNotSensitive(key);
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function setJSON(key, value) {
  assertNotSensitive(key);
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function remove(key) {
  assertNotSensitive(key);
  await AsyncStorage.removeItem(key);
}

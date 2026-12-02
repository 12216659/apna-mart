// Persistence adapter.
//  - Tokens: Expo SecureStore on iOS/Android. On web SecureStore does not exist, so tokens are kept
//    in memory only (lost on reload) until the backend supports an httpOnly refresh cookie (docs Q7).
//  - Non-sensitive flags (onboarding, language, selected location): AsyncStorage.
// Never log values read from here.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { STORAGE_KEYS } from '../config/constants';

const isWeb = Platform.OS === 'web';
const memoryTokens = new Map();

async function secureGet(key) {
  if (isWeb) return memoryTokens.get(key) ?? null;
  return SecureStore.getItemAsync(key);
}

async function secureSet(key, value) {
  if (isWeb) {
    memoryTokens.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}

async function secureDelete(key) {
  if (isWeb) {
    memoryTokens.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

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

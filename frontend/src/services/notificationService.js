// /notifications – docs/API_CONTRACT_DRAFT.md (F11) + Expo push registration.
import { Platform } from 'react-native';
import Constants from 'expo-constants';

import api from './apiClient';
import * as storage from './storageService';
import { STORAGE_KEYS } from '../config/constants';

const unwrap = (res) => (res && typeof res === 'object' && 'data' in res ? res.data : res);
const enc = encodeURIComponent;

export const getNotifications = async ({ page = 1, pageSize = 20, signal } = {}) => unwrap(await api.get('/notifications', { query: { page, pageSize }, signal }));
export const getUnreadCount = async ({ signal } = {}) => unwrap(await api.get('/notifications/unread-count', { signal }));
export const markRead = async (id) => unwrap(await api.post(`/notifications/${enc(id)}/read`, {}));
export const markAllRead = async () => unwrap(await api.post('/notifications/read-all', {}));
export const getPreferences = async ({ signal } = {}) => unwrap(await api.get('/notifications/preferences', { signal }));
export const updatePreferences = async (patch) => unwrap(await api.patch('/notifications/preferences', patch));
export const registerDevice = async (token) => unwrap(await api.post('/notifications/devices', { token, platform: Platform.OS }));
export const unregisterDevice = async (token) => unwrap(await api.delete(`/notifications/devices/${enc(token)}`));

/**
 * Why remote push may be unavailable on this build (null = available):
 *  - web: no Expo push on web
 *  - expoGo: Expo Go can't receive remote push (SDK 53+) – needs a development build
 *  - noProject: no EAS projectId configured yet (needed to create a push token)
 */
export function pushUnavailableReason() {
  if (Platform.OS === 'web') return 'web';
  if (Constants.executionEnvironment === 'storeClient' || Constants.appOwnership === 'expo') return 'expoGo';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  if (!projectId) return 'noProject';
  return null;
}

/**
 * Ask permission (after the app has explained why) and register this device's Expo push token.
 * Returns { status: 'registered' | 'denied' | 'unavailable', token?, reason? }.
 * expo-notifications is loaded lazily so web / tests never touch the native module.
 */
export async function enablePush() {
  const reason = pushUnavailableReason();
  if (reason) return { status: 'unavailable', reason };
  const Notifications = require('expo-notifications');
  const Device = require('expo-device');
  if (!Device.isDevice) return { status: 'unavailable', reason: 'simulator' };
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('orders', { name: 'Orders', importance: Notifications.AndroidImportance.HIGH });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return { status: 'denied' };
  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await registerDevice(token);
  await storage.setJSON(STORAGE_KEYS.PUSH_TOKEN, token);
  return { status: 'registered', token };
}

/** On logout: stop pushes for the old user on this phone. Never blocks logout. */
export async function forgetDevice() {
  try {
    const token = await storage.getJSON(STORAGE_KEYS.PUSH_TOKEN);
    if (!token) return;
    await storage.remove(STORAGE_KEYS.PUSH_TOKEN);
    await unregisterDevice(token);
  } catch {
    // offline – the backend also moves a token to whoever registers it next
  }
}

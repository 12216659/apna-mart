// Live updates over Supabase Realtime. The messages are empty: they only say "ask the API again", so the
// usual session checks apply to everything the app shows. Polling continues as the fallback.
import { RealtimeClient } from '@supabase/realtime-js';

import api from './apiClient';

const unwrap = (res) => res?.data ?? res;

export const getLiveAddress = async ({ signal } = {}) => unwrap(await api.get('/notifications/live', { signal }));

/**
 * Runs `onChange` for every signal on this person's own topic, and `onShopChange` for every signal on the
 * shared one (a shop's prices, stock, products or opening changed); each also after a (re)connection, for
 * anything missed. Returns stop().
 */
export function listen({ url, key, topic, catalogTopic }, onChange, onShopChange) {
  const client = new RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: key } });
  const join = (name, fn) =>
    client
      .channel(name)
      .on('broadcast', { event: 'changed' }, fn)
      .subscribe((status) => status === 'SUBSCRIBED' && fn());
  join(topic, onChange);
  if (catalogTopic && onShopChange) join(catalogTopic, onShopChange);
  return () => {
    client.removeAllChannels();
    client.disconnect();
  };
}

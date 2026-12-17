// Live updates over Supabase Realtime. The messages are empty: they only say "ask the API again", so the
// usual session checks apply to everything the app shows. Polling continues as the fallback.
import { RealtimeClient } from '@supabase/realtime-js';

import api from './apiClient';

const unwrap = (res) => res?.data ?? res;

export const getLiveAddress = async ({ signal } = {}) => unwrap(await api.get('/notifications/live', { signal }));

/** Runs `onChange` for every signal, and after each (re)connection for anything missed. Returns stop(). */
export function listen({ url, key, topic }, onChange) {
  const client = new RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: key } });
  client
    .channel(topic)
    .on('broadcast', { event: 'changed' }, onChange)
    .subscribe((status) => status === 'SUBSCRIBED' && onChange());
  return () => {
    client.removeAllChannels();
    client.disconnect();
  };
}

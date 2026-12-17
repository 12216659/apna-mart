// Live updates. After a change is saved, everyone it concerns gets an empty "changed" message over Supabase
// Realtime and their app asks this API again. Nothing about orders, codes or people travels over Realtime,
// so it needs no Supabase log-in: the topic is an unguessable name per user that only this API hands out.
import { ok, sha256 } from './lib.js';

const topicOf = (config, userId) => sha256(`live:${config.otpKey}:${userId}`);

/** GET /notifications/live – where this user's app should listen; topic null = not available, keep polling. */
export const liveAddress = async (c, user) => ok(c.live ? { url: c.live.url, key: c.live.key, topic: await topicOf(c.config, user.id) } : { url: null, key: null, topic: null });

/** Never fails the request: the app also polls. */
export async function signalAll(live, config, userIds, log) {
  if (!live || !userIds.size) return;
  try {
    await live.publish(await Promise.all([...userIds].map((id) => topicOf(config, id))));
  } catch (error) {
    log(`Live update failed: ${error?.message || error}`);
  }
}

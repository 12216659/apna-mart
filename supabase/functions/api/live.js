// Live updates. After a change is saved, everyone it concerns gets an empty "changed" message over Supabase
// Realtime and their app asks this API again. Nothing about orders, codes or people travels over Realtime,
// so it needs no Supabase log-in: the topic is an unguessable name per user that only this API hands out.
import { ok, sha256 } from './lib.js';

const topicOf = (config, userId) => sha256(`live:${config.otpKey}:${userId}`);
/** One channel every signed-in app shares: "a shop's prices, stock, products or opening changed". */
const catalogTopicOf = (config) => sha256(`live:${config.otpKey}:catalog`);

/** GET /notifications/live – where this user's app should listen; topic null = not available, keep polling. */
export const liveAddress = async (c, user) =>
  ok(c.live ? { url: c.live.url, key: c.live.key, topic: await topicOf(c.config, user.id), catalogTopic: await catalogTopicOf(c.config) } : { url: null, key: null, topic: null, catalogTopic: null });

// Which successful changes concern whom beyond the people an order or notification names:
// admins hear about new customers, store applications, orders and each other's changes;
// the shared channel hears about anything that changes what customers see in a shop.
const FOR_ADMINS = /^\/(orders|shopkeeper\/(orders|applications$)|delivery\/|auth\/register$|admin\/)/;
const FOR_EVERYONE = /^\/(shopkeeper\/(products|store$)|admin\/(products|categories|stores|range-requests|settings)|orders$|orders\/[^/]+\/(cancel|payment\/[a-z-]+)$)/;

/** After a change is saved. Never fails the request: the app also polls. */
export async function signalChange(db, live, config, path, log) {
  if (!live) return;
  try {
    const topics = FOR_EVERYONE.test(path) ? [await catalogTopicOf(config)] : [];
    if (FOR_ADMINS.test(path)) {
      const admins = await db.q(`select id from app.users where role = 'admin' and status = 'active'`);
      topics.push(...(await Promise.all(admins.map((a) => topicOf(config, a.id)))));
    }
    if (topics.length) await live.publish(topics);
  } catch (error) {
    log(`Live update failed: ${error?.message || error}`);
  }
}

/** Never fails the request: the app also polls. */
export async function signalAll(live, config, userIds, log) {
  if (!live || !userIds.size) return;
  try {
    await live.publish(await Promise.all([...userIds].map((id) => topicOf(config, id))));
  } catch (error) {
    log(`Live update failed: ${error?.message || error}`);
  }
}

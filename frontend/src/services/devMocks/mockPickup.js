// DEV-ONLY pickup rules (docs/API_CONTRACT_DRAFT.md § Pickup): time slots from the shop's own hours,
// travel estimates, and telling the shop once when the customer has arrived.
import { distanceMetres } from './mockGeo';
import { notify } from './mockNotify';

const SLOT_MINUTES = 30;
const PREPARE_MINUTES = 20; // the shop needs this long before the first slot
const MAX_SLOTS = 12;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const ARRIVAL_RADIUS_M = 100;

const atTime = (day, hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
};

/** Bookable slots on the next day the shop is open (today if any are left). Times are the shop's local time. */
export function pickupSlots(store, now = new Date()) {
  const step = SLOT_MINUTES * 60 * 1000;
  for (let ahead = 0; ahead < 7; ahead += 1) {
    const day = new Date(now);
    day.setDate(day.getDate() + ahead);
    const hours = (store.hours || []).find((h) => h.day === DAY_KEYS[day.getDay()]);
    if (!hours || hours.closed) continue;
    const close = atTime(day, hours.close).getTime();
    const earliest = Math.max(atTime(day, hours.open).getTime(), now.getTime() + PREPARE_MINUTES * 60 * 1000);
    const slots = [];
    for (let at = Math.ceil(earliest / step) * step; at + step <= close && slots.length < MAX_SLOTS; at += step) {
      slots.push({ startsAt: new Date(at).toISOString(), endsAt: new Date(at + step).toISOString() });
    }
    if (slots.length) return slots;
  }
  return [];
}

/**
 * Travel ESTIMATE from straight-line distance (× 1.3 for streets): walking up to 1.5 km, else a
 * two-wheeler. A real backend replaces this with a routing provider; the app always shows it with "~".
 */
export function estimateTravel(from, to) {
  if (![from, to].every((p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude))) return null;
  const direct = distanceMetres(from, to);
  const road = direct * 1.3;
  const mode = road <= 1500 ? 'walk' : 'ride';
  return { distanceMetres: Math.round(direct), minutes: rideOrWalkMinutes(road, mode), mode, isEstimate: true };
}
const rideOrWalkMinutes = (road, mode) => Math.max(1, Math.ceil(road / (mode === 'walk' ? 75 : 300)));

/** Minutes for a delivery partner to cover a list of points (estimate, two-wheeler speed). */
export function rideMinutes(points) {
  let road = 0;
  for (let i = 1; i < points.length; i += 1) road += distanceMetres(points[i - 1], points[i]) * 1.3;
  return rideOrWalkMinutes(road, 'ride');
}

/** Records the customer's arrival the first time they are within ARRIVAL_RADIUS_M, and tells the shop. */
export function checkArrival(db, order, store, at) {
  const near = distanceMetres(at, store) <= ARRIVAL_RADIUS_M;
  if (!near || order.arrivedAt) return near;
  order.arrivedAt = new Date().toISOString();
  const owner = db.users.find((u) => u.storeId === store.id);
  notify(db, owner?.id, 'customer_arrived', {
    title: 'Customer has arrived',
    body: `The customer for order ${order.orderNumber} is at your store.`,
    params: { number: order.orderNumber },
    data: { orderId: order.id },
  });
  return true;
}

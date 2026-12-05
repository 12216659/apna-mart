// DEV-ONLY geometry shared by the mock endpoints. The real backend does this in PostGIS:
//   ST_DWithin(stores.location, ST_MakePoint(:lng, :lat)::geography, stores.effective_radius)
// with a GiST index on stores.location (docs/API_CONTRACT_DRAFT.md § Store service range).

/** Default radius for stores created before per-store ranges existed (metres). */
export const DEFAULT_SERVICE_RADIUS_M = 500;

/** Great-circle (haversine) distance in metres between two { latitude, longitude } points. */
export function distanceMetres(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The radius a store actually serves: its own range, never above the admin's platform cap. */
export const effectiveRadius = (store, capMetres = Infinity) => Math.min(store.serviceRadiusMetres ?? DEFAULT_SERVICE_RADIUS_M, capMetres);

/** True when `point` is inside the store's effective service radius (boundary included). */
export const serves = (store, point) => distanceMetres(point, store) <= (store.radiusMetres ?? effectiveRadius(store));

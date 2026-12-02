// Selected delivery location. Device GPS / geocoding arrive in F3 (locationService).
// Only non-sensitive data (coords + label + addressId) is persisted.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { STORAGE_KEYS } from '../config/constants';
import * as storage from '../services/storageService';

export const PERMISSION = Object.freeze({ UNKNOWN: 'unknown', GRANTED: 'granted', DENIED: 'denied' });

const LocationContext = createContext(null);

function isValidLocation(loc) {
  return loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude);
}

export function LocationProvider({ children }) {
  const [selected, setSelected] = useState(null); // { latitude, longitude, label, addressId? }
  const [permission, setPermission] = useState(PERMISSION.UNKNOWN);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const saved = await storage.getJSON(STORAGE_KEYS.SELECTED_LOCATION);
      if (isValidLocation(saved)) setSelected(saved);
      setReady(true);
    })();
  }, []);

  const setLocation = useCallback(async (loc) => {
    if (!isValidLocation(loc)) return;
    const clean = { latitude: loc.latitude, longitude: loc.longitude, label: loc.label ?? '', addressId: loc.addressId ?? null };
    setSelected(clean);
    await storage.setJSON(STORAGE_KEYS.SELECTED_LOCATION, clean);
  }, []);

  const clearLocation = useCallback(async () => {
    setSelected(null);
    await storage.remove(STORAGE_KEYS.SELECTED_LOCATION);
  }, []);

  const value = useMemo(
    () => ({ selected, permission, setPermission, setLocation, clearLocation, ready }),
    [selected, permission, setLocation, clearLocation, ready]
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside LocationProvider');
  return ctx;
}

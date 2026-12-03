// Selected shopping location (every store/product query sends these coordinates) and the
// in-progress map pick. Only coords + label + addressId are persisted (AsyncStorage);
// the draft pick lives in memory so coordinates never end up in route params / web URLs.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { STORAGE_KEYS } from '../config/constants';
import * as storage from '../services/storageService';

const LocationContext = createContext(null);

function isValidLocation(loc) {
  return loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude);
}

export function LocationProvider({ children }) {
  const [selected, setSelected] = useState(null); // { latitude, longitude, label, addressId? }
  const [draftPick, setDraftPickState] = useState(null); // { latitude, longitude, place?, at }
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

  const setDraftPick = useCallback((pick) => {
    setDraftPickState(pick && isValidLocation(pick) ? { ...pick, at: Date.now() } : null);
  }, []);

  const clearLocation = useCallback(async () => {
    setSelected(null);
    await storage.remove(STORAGE_KEYS.SELECTED_LOCATION);
  }, []);

  const value = useMemo(
    () => ({ selected, setLocation, clearLocation, ready, draftPick, setDraftPick }),
    [selected, setLocation, clearLocation, ready, draftPick, setDraftPick]
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside LocationProvider');
  return ctx;
}

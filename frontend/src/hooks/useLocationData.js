// Screen-facing hooks for F3: device location, geocoding, serviceability and saved addresses.
import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import * as locationService from '../services/locationService';
import * as addressService from '../services/addressService';
import useDebounce from './useDebounce';

const round = (n) => Math.round(n * 1e5) / 1e5; // ~1 m – stable cache keys while dragging

/** Location permission + one-shot GPS fix. */
export function useDeviceLocation() {
  const [permission, setPermission] = useState(locationService.PERMISSION.UNKNOWN);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    let alive = true;
    locationService.getPermission().then((p) => alive && setPermission(p)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  /** Asks for permission if needed, then returns { latitude, longitude } or throws. */
  const locate = useCallback(async () => {
    setLocating(true);
    try {
      let p = await locationService.getPermission();
      if (p !== locationService.PERMISSION.GRANTED && p !== locationService.PERMISSION.BLOCKED) p = await locationService.requestPermission();
      setPermission(p);
      if (p !== locationService.PERMISSION.GRANTED) {
        const err = new Error('permission');
        err.permission = p;
        throw err;
      }
      return await locationService.getCurrentPosition();
    } finally {
      setLocating(false);
    }
  }, []);

  return { permission, locating, locate, PERMISSION: locationService.PERMISSION };
}

export function useReverseGeocode(coords) {
  const key = coords ? [round(coords.latitude), round(coords.longitude)] : null;
  return useQuery({
    queryKey: ['reverse', key],
    queryFn: ({ signal }) => locationService.reverseGeocode(coords, { signal }),
    enabled: Boolean(coords) && locationService.isGeocoderConfigured(),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
}

export function usePlaceSearch(query, near) {
  const q = useDebounce(query.trim(), 400);
  return useQuery({
    queryKey: ['places', q, near ? [Math.round(near.latitude * 100), Math.round(near.longitude * 100)] : null],
    queryFn: ({ signal }) => locationService.searchPlaces(q, { near, signal }),
    enabled: q.length >= 3 && locationService.isGeocoderConfigured(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

/** Backend's serviceability check for a point (any store whose range covers it). */
export function useServiceability(coords) {
  const key = coords ? [round(coords.latitude), round(coords.longitude)] : null;
  return useQuery({
    queryKey: ['serviceability', key],
    queryFn: ({ signal }) => addressService.checkServiceability(coords, { signal }),
    enabled: Boolean(coords),
    staleTime: 60 * 1000,
  });
}

export function useAddresses() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: ({ signal }) => addressService.listAddresses({ signal }),
    enabled: Boolean(user),
  });
}

export function useAddressMutations() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['addresses', user?.id] });
  return {
    save: useMutation({
      mutationFn: ({ id, ...fields }) => (id ? addressService.updateAddress(id, fields) : addressService.createAddress(fields)),
      onSuccess: invalidate,
    }),
    remove: useMutation({ mutationFn: (id) => addressService.deleteAddress(id), onSuccess: invalidate }),
    makeDefault: useMutation({ mutationFn: (id) => addressService.setDefaultAddress(id), onSuccess: invalidate }),
  };
}

// While the pickup tracking screen is open: follows the customer's position (only with permission),
// sends it to the backend for a fresh travel estimate, and lets the backend tell the shop on arrival.
// Foreground only – with the screen closed nothing is tracked or sent.
import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import * as locationService from '../services/locationService';
import * as orderService from '../services/orderService';

const { PERMISSION } = locationService;

/** `active`: the order is still waiting to be collected. → { position, travel, arrived, sharing, ask, blocked } */
export default function usePickupArrival(orderId, active) {
  const qc = useQueryClient();
  const [permission, setPermission] = useState(PERMISSION.UNKNOWN);
  const [position, setPosition] = useState(null);
  const [report, setReport] = useState(null); // { travel, arrived }

  useEffect(() => {
    let alive = true;
    locationService
      .getPermission()
      .then((p) => alive && setPermission(p))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const sharing = active && permission === PERMISSION.GRANTED;

  useEffect(() => {
    if (!sharing || !orderId) return undefined;
    let alive = true;
    let stop = null;
    let told = false;
    const onFix = async (fix) => {
      if (!alive) return;
      setPosition({ latitude: fix.latitude, longitude: fix.longitude });
      try {
        const next = await orderService.reportPickupPosition(orderId, fix);
        if (!alive) return;
        setReport(next);
        if (next.arrived && !told) {
          told = true;
          qc.invalidateQueries({ queryKey: ['tracking', orderId] });
        }
      } catch {
        // Offline, or the order has just been collected: the next fix or poll sorts it out.
      }
    };
    locationService
      .watchPosition(onFix)
      .then((fn) => (alive ? (stop = fn) : fn()))
      .catch(() => {});
    return () => {
      alive = false;
      stop?.();
    };
  }, [sharing, orderId, qc]);

  /** Asks for location permission (from a button, never on its own). */
  const ask = useCallback(async () => {
    const p = await locationService.requestPermission();
    setPermission(p);
    return p;
  }, []);

  return { position, travel: report?.travel ?? null, arrived: Boolean(report?.arrived), sharing, ask, blocked: permission === PERMISSION.BLOCKED };
}

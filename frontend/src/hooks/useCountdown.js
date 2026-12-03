import { useCallback, useEffect, useState } from 'react';

/**
 * Seconds-remaining countdown to an absolute deadline (survives re-renders and background time).
 * `start(seconds)` sets a new deadline; returns `{ remaining, start }`.
 */
export default function useCountdown(initialSeconds = 0) {
  const [deadline, setDeadline] = useState(() => Date.now() + initialSeconds * 1000);
  const [remaining, setRemaining] = useState(initialSeconds);

  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    const id = setInterval(tick, 1000);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [deadline]);

  const start = useCallback((seconds) => {
    setRemaining(Math.max(0, seconds));
    setDeadline(Date.now() + Math.max(0, seconds) * 1000);
  }, []);

  return { remaining, start };
}

export function formatSeconds(total) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

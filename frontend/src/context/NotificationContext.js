// Notifications (F11): unread count for the bell badge, de-duplication (push + polling can both
// deliver the same item), and an in-app banner when something new arrives while the app is open.
// The server list is polled every 30 s while signed in (not for admins: nothing there is time-critical); on a development build, Expo push also
// delivers when the app is closed (see notificationService.enablePush).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useAuth } from './AuthContext';
import * as notificationService from '../services/notificationService';

const NotificationContext = createContext(null);
const POLL_MS = 30_000;

/** Localised title/body for a notification (falls back to the server's English text). */
export function notificationText(n, t) {
  const p = { ...(n.params || {}) };
  return {
    title: t(`notif.${n.type}.title`, { ...p, defaultValue: n.title }),
    body: t(`notif.${n.type}.body`, { ...p, defaultValue: n.body }),
  };
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [latest, setLatest] = useState(null); // newest unseen notification → banner
  const seenIds = useRef(new Set());
  const primed = useRef(false);
  const userId = user?.id;
  const polls = user?.role !== 'admin';

  // Returns false for a notification id we've already handled (push + polling can both deliver it).
  const markSeen = useCallback((id) => {
    if (!id || seenIds.current.has(id)) return false;
    seenIds.current.add(id);
    return true;
  }, []);

  const check = useCallback(async () => {
    try {
      const page = await notificationService.getNotifications({ pageSize: 5 });
      setUnreadCount(page.unreadCount ?? 0);
      const fresh = (page.items || []).filter((n) => !n.read && markSeen(n.id));
      // The first load only primes the "seen" set – no banner for old items.
      if (primed.current && fresh.length) setLatest({ ...fresh[0], ...notificationText(fresh[0], t) });
      primed.current = true;
    } catch {
      // offline / signed out – the next poll retries
    }
  }, [markSeen, t]);

  useEffect(() => {
    primed.current = false;
    seenIds.current = new Set();
    if (!userId) {
      Promise.resolve().then(() => setUnreadCount(0));
      return undefined;
    }
    Promise.resolve().then(check);
    const id = polls ? setInterval(check, POLL_MS) : null;
    const sub = AppState.addEventListener?.('change', (s) => s === 'active' && check());
    return () => {
      clearInterval(id);
      sub?.remove?.();
    };
  }, [userId, polls, check]);

  const dismissLatest = useCallback(() => setLatest(null), []);
  const value = useMemo(() => ({ unreadCount, setUnreadCount, markSeen, refresh: check, latest, dismissLatest }), [unreadCount, markSeen, check, latest, dismissLatest]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}

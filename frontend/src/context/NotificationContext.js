// Unread count + push handling. Expo push registration and de-duplication land in F11.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const seenIds = useRef(new Set());

  // Returns false for a notification id we've already handled (push + socket can both deliver it).
  const markSeen = useCallback((id) => {
    if (!id || seenIds.current.has(id)) return false;
    seenIds.current.add(id);
    return true;
  }, []);

  const value = useMemo(() => ({ unreadCount, setUnreadCount, markSeen }), [unreadCount, markSeen]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}

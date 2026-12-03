// F11: notification centre list + preferences (TanStack Query over notificationService).
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import * as notificationService from '../services/notificationService';
import { PAGE_SIZE } from '../config/constants';

export function useNotificationList() {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: ['notifications', user?.id],
    queryFn: ({ pageParam, signal }) => notificationService.getNotifications({ page: pageParam, pageSize: PAGE_SIZE, signal }),
    enabled: Boolean(user),
    initialPageParam: 1,
    getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined),
  });
}

/** Mark one / all read; keeps the bell badge in step with the server's count. */
export function useNotificationActions() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { setUnreadCount } = useNotifications();
  const key = ['notifications', user?.id];

  // Flip `read` in the cached pages straight away so the list doesn't flash.
  const patchCache = (pred) =>
    qc.setQueryData(key, (data) =>
      data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((n) => (pred(n) ? { ...n, read: true } : n)) })) } : data
    );

  const markRead = useMutation({
    mutationFn: (id) => notificationService.markRead(id),
    onMutate: (id) => patchCache((n) => n.id === id),
    onSuccess: (res) => setUnreadCount(res?.unreadCount ?? 0),
  });
  const markAllRead = useMutation({
    mutationFn: () => notificationService.markAllRead(),
    onMutate: () => patchCache(() => true),
    onSuccess: () => setUnreadCount(0),
  });
  return { markRead, markAllRead };
}

export function useNotificationPreferences() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ['notificationPrefs', user?.id];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => notificationService.getPreferences({ signal }),
    enabled: Boolean(user),
  });
  const update = useMutation({
    mutationFn: (patch) => notificationService.updatePreferences(patch),
    // Optimistic toggle; roll back if the server refuses.
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData(key);
      if (prev) qc.setQueryData(key, { ...prev, preferences: { ...prev.preferences, ...patch } });
      return { prev };
    },
    onError: (_e, _p, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSuccess: (data) => qc.setQueryData(key, data),
  });
  return { ...query, update };
}

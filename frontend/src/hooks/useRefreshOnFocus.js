// Screens inside tabs and the admin menu stay mounted, so coming back to one would show old data. This
// reloads a query when its screen is shown again and the data has gone stale. Wraps a query hook:
//   return useRefreshOnFocus(useQuery({ … }));
// Outside a screen (no navigation around it) it does nothing.
import { useContext, useEffect, useRef } from 'react';
import { NavigationContext } from '@react-navigation/native';

export default function useRefreshOnFocus(query) {
  const navigation = useContext(NavigationContext);
  const { isStale, isFetching, refetch } = query; // read while rendering, so the query reports when it turns stale
  const hasData = query.data !== undefined;
  const latest = useRef(null);
  useEffect(() => {
    latest.current = { due: isStale && !isFetching && hasData, refetch };
  });
  useEffect(
    () =>
      navigation?.addListener?.('focus', () => {
        if (latest.current?.due) latest.current.refetch();
      }),
    [navigation]
  );
  return query;
}

import { useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';

/** `isOffline` is true only when we positively know there is no connection (null = still unknown). */
export default function useNetworkStatus() {
  const [state, setState] = useState({ isConnected: null, isInternetReachable: null });

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((s) =>
      setState({ isConnected: s.isConnected, isInternetReachable: s.isInternetReachable })
    );
    return unsubscribe;
  }, []);

  return {
    ...state,
    isOffline: state.isConnected === false || state.isInternetReachable === false,
  };
}

// "Directions" and "Call" buttons: opens the maps or phone app, or says why it can't.
import { useCallback } from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useToast } from '../components/common/Toast';
import { mapsUrl } from '../utils/maps';

export default function useExternalApps() {
  const { t } = useTranslation();
  const toast = useToast();

  const open = useCallback(
    async (url, failedKey) => {
      try {
        await Linking.openURL(url);
      } catch {
        toast.show(t(failedKey), 'error');
      }
    },
    [t, toast]
  );

  return {
    openDirections: useCallback((point) => open(mapsUrl(point), 'rider.nav.noMapsApp'), [open]),
    call: useCallback((phone) => open(`tel:${phone}`, 'track.callFailed'), [open]),
  };
}

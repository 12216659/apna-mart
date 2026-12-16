// Links that open the phone's own apps. Nothing is sent anywhere by the app itself.
import { Platform } from 'react-native';

/** Directions in the phone's maps app, from wherever the user is. */
export function mapsUrl({ latitude, longitude }, os = Platform.OS) {
  if (os === 'ios') return `maps://?daddr=${latitude},${longitude}&dirflg=d`;
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

// Opens the payment gateway's page. On a phone: the browser, where UPI apps work. On the website: a tab of
// its own, because loading another page here would sign the customer out (web logins live in memory only).
// Browsers block tabs that open after waiting for the server, so the tab opens with the press itself.
import { Linking, Platform } from 'react-native';

/** Call directly from the press → { open(url), cancel() }. */
export function preparePaymentPage() {
  const web = Platform.OS === 'web';
  const tab = web ? window.open('', '_blank') : null;
  if (tab) tab.opener = null; // the payment page can't reach back into the shop
  return {
    async open(url) {
      if (!/^https?:\/\//.test(url || '')) {
        tab?.close();
        throw new Error('Not a payment page');
      }
      if (tab) tab.location.replace(url);
      else if (web) window.location.assign(url); // tabs are blocked here: paying still works, signing in again follows
      else await Linking.openURL(url);
    },
    cancel: () => tab?.close(),
  };
}

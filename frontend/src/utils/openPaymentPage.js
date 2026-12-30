// Opens the payment gateway's page. On a phone: the browser, where UPI apps work. On the website: a tab of
// its own, so the order stays open here and is up to date when the customer comes back.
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
      else if (web) window.location.assign(url); // tabs are blocked here: paying still works
      else await Linking.openURL(url);
    },
    cancel: () => tab?.close(),
  };
}

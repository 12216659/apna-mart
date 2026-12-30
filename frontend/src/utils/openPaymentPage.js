// Opens the payment gateway's page. On a phone: the browser, where UPI apps work. On the website: this tab;
// the gateway sends it back to the order (public/payment-return.html) and the customer is still signed in.
// Only when the browser refuses to store the sign-in does the page get a tab of its own. Browsers block tabs
// that open after waiting for the server, so that tab opens with the press itself.
import { Linking, Platform } from 'react-native';

import { loginSurvivesPageLoad } from '../services/storageService';

/** Call directly from the press → { open(url), cancel() }. */
export function preparePaymentPage() {
  const web = Platform.OS === 'web';
  const tab = web && !loginSurvivesPageLoad() ? window.open('', '_blank') : null;
  if (tab) tab.opener = null; // the payment page can't reach back into the shop
  return {
    async open(url) {
      if (!/^https?:\/\//.test(url || '')) {
        tab?.close();
        throw new Error('Not a payment page');
      }
      if (tab) tab.location.replace(url);
      else if (web) window.location.assign(url);
      else await Linking.openURL(url);
    },
    cancel: () => tab?.close(),
  };
}

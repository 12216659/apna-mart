// The gateway's page on the website: in this tab, or in its own when the browser can't keep the customer signed in.
import { Linking, Platform } from 'react-native';

import { loginSurvivesPageLoad } from '../services/storageService';
import { preparePaymentPage } from '../utils/openPaymentPage';

jest.mock('../services/storageService', () => ({ loginSurvivesPageLoad: jest.fn(() => false) }));
const URL_ = 'https://mercury.phonepe.com/page/1';
const os = Platform.OS;
const before = global.window.open;
const location = global.window.location;
afterEach(() => {
  Platform.OS = os;
  global.window.open = before;
  global.window.location = location;
});

it('web: the page opens in this tab when the customer stays signed in', async () => {
  Platform.OS = 'web';
  loginSurvivesPageLoad.mockReturnValueOnce(true);
  global.window.open = jest.fn();
  global.window.location = { assign: jest.fn() };
  await preparePaymentPage().open(URL_);
  expect(global.window.open).not.toHaveBeenCalled();
  expect(global.window.location.assign).toHaveBeenCalledWith(URL_);
});

it('web, sign-in not stored: the tab opens with the press itself, gets the address later and can not reach this page', async () => {
  Platform.OS = 'web';
  const tab = { opener: {}, location: { replace: jest.fn() }, close: jest.fn() };
  global.window.open = jest.fn(() => tab);
  const page = preparePaymentPage();
  expect(global.window.open).toHaveBeenCalledTimes(1); // before any waiting, or browsers block it
  await page.open(URL_);
  expect(tab.opener).toBeNull();
  expect(tab.location.replace).toHaveBeenCalledWith(URL_);
});

it('web: nothing to pay closes the empty tab; a blocked tab uses this one', async () => {
  Platform.OS = 'web';
  const tab = { location: { replace: jest.fn() }, close: jest.fn() };
  global.window.open = jest.fn(() => tab);
  preparePaymentPage().cancel();
  expect(tab.close).toHaveBeenCalled();
  global.window.open = jest.fn(() => null);
  global.window.location = { assign: jest.fn() };
  await preparePaymentPage().open(URL_);
  expect(global.window.location.assign).toHaveBeenCalledWith(URL_);
});

it('phones: opens in the browser; anything that is not a web address is refused', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await preparePaymentPage().open(URL_);
  expect(open).toHaveBeenCalledWith(URL_);
  await expect(preparePaymentPage().open('javascript:alert(1)')).rejects.toThrow();
});

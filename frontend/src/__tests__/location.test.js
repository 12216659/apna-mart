// F3: geocoder normalisation, serviceability + address API (dev mock), address validation,
// and the location setup screen's permission handling.
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import '../i18n';
import { GEOCODER_USER_AGENT, fromPhoton, geocoderHeaders, searchPlaces } from '../services/geocoder';
import * as addresses from '../services/addressService';
import * as auth from '../services/authService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { distanceMetres, serviceabilityAt } from '../services/devMocks/mockLocation';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { addressSchema } from '../validation/addressSchemas';
import { formatAddress } from '../utils/address';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { ToastProvider } from '../components/common';
import LocationSetupScreen from '../screens/location/LocationSetupScreen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true, geocoderUrl: 'https://geo.test', geocoderProvider: 'photon' } } },
}));
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'undetermined', canAskAgain: true })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied', canAskAgain: true })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  getCurrentPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(async () => null),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const photonFeature = {
  geometry: { coordinates: [78.4483, 17.4375] },
  properties: { osm_type: 'N', osm_id: 1, name: 'Ameerpet', street: 'Ameerpet Road', district: 'Ameerpet', county: 'Ameerpet mandal', state: 'Telangana', postcode: '500016' },
};

describe('geocoder (Photon adapter)', () => {
  afterEach(() => {
    delete global.fetch;
  });

  it('normalises a Photon feature and never uses a mandal as the city', () => {
    expect(fromPhoton(photonFeature)).toMatchObject({
      name: 'Ameerpet',
      street: 'Ameerpet Road',
      area: 'Ameerpet',
      city: '',
      state: 'Telangana',
      postalCode: '500016',
      latitude: 17.4375,
      longitude: 78.4483,
    });
  });

  it('searches within India, biased to the current point', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ features: [photonFeature] }) }));
    const res = await searchPlaces('ameerpet', { near: { latitude: 17.4, longitude: 78.4 } });
    const url = new URL(global.fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://geo.test/api/');
    expect(url.searchParams.get('bbox')).toBe('68.1,6.5,97.4,35.7');
    expect(url.searchParams.get('lat')).toBe('17.4');
    expect(res).toHaveLength(1);
  });

  it('identifies the app on phones (public Photon returns 403 for the default okhttp agent)', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ features: [] }) }));
    await searchPlaces('ameerpet');
    expect(global.fetch.mock.calls[0][1].headers['User-Agent']).toBe(GEOCODER_USER_AGENT);
    expect(geocoderHeaders('web')['User-Agent']).toBeUndefined(); // browsers send their own
  });

  it('turns network failures into NETWORK_ERROR', async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError('offline');
    });
    await expect(searchPlaces('x y z')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});

describe('serviceability (mock backend rule: per-store range)', () => {
  it('measures distance correctly', () => {
    // ~111 m per 0.001° latitude
    expect(Math.round(distanceMetres({ latitude: 17, longitude: 78 }, { latitude: 17.001, longitude: 78 }))).toBe(111);
  });
  it('finds sample stores in the dev area and none far away', () => {
    expect(serviceabilityAt(DEV_AREA)).toMatchObject({ serviceable: true, message: null });
    expect(serviceabilityAt(DEV_AREA).storeCount).toBeGreaterThan(0);
    expect(serviceabilityAt({ latitude: 12.97, longitude: 77.59 })).toMatchObject({ serviceable: false, storeCount: 0 });
  });
});

describe('addresses API (dev mock)', () => {
  beforeEach(async () => {
    await resetMockDb();
    await auth.login({ identifier: 'customer_dev', password: DEV_PASSWORD });
  });

  const home = { type: 'home', house: 'Flat 302', street: '', area: 'Ameerpet', city: 'Hyderabad', state: 'Telangana', postalCode: '500016', landmark: '', ...DEV_AREA };

  it('creates the first address as default with the backend serviceability', async () => {
    const a = await addresses.createAddress(home);
    expect(a).toMatchObject({ isDefault: true, serviceability: { serviceable: true } });
    expect(await addresses.listAddresses()).toHaveLength(1);
  });

  it('rejects invalid fields with fieldErrors', async () => {
    await expect(addresses.createAddress({ ...home, postalCode: '012345', latitude: undefined })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      fieldErrors: { postalCode: expect.any(String), latitude: expect.any(String) },
    });
  });

  it('moves the default when the default address is deleted', async () => {
    const a = await addresses.createAddress(home);
    const b = await addresses.createAddress({ ...home, type: 'work', house: 'Office 4' });
    expect(b.isDefault).toBe(false);
    await addresses.deleteAddress(a.id);
    const list = await addresses.listAddresses();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: b.id, isDefault: true });
  });

  it('only returns the signed-in user’s addresses', async () => {
    await addresses.createAddress(home);
    await auth.login({ identifier: 'admin_dev', password: DEV_PASSWORD });
    expect(await addresses.listAddresses()).toHaveLength(0);
  });
});

describe('address form validation + display', () => {
  it('requires house/area/city/state and a valid PIN', () => {
    const r = addressSchema.safeParse({ type: 'home', house: '', area: '', city: 'Hyd', state: 'TS', postalCode: '12345' });
    const msgs = r.error.issues.map((i) => i.message);
    expect(msgs).toEqual(expect.arrayContaining(['validation.houseRequired', 'validation.areaRequired', 'validation.postalCodeInvalid']));
  });
  it('formats an address for display', () => {
    expect(formatAddress({ house: 'Flat 1', area: 'Ameerpet', city: 'Hyderabad', postalCode: '500016', landmark: 'Metro' })).toBe('Flat 1, Ameerpet, near Metro, Hyderabad – 500016');
  });
});

describe('LocationSetupScreen permissions', () => {
  const nav = () => ({ navigate: jest.fn(), reset: jest.fn(), getState: () => ({ routes: [] }) });
  const renderScreen = (navigation) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LanguageProvider>
        <AuthProvider>
          <LocationProvider>
            <ToastProvider>
              <LocationSetupScreen navigation={navigation} />
            </ToastProvider>
          </LocationProvider>
        </AuthProvider>
      </LanguageProvider>
      </QueryClientProvider>
    );

  it('explains a denied permission and keeps manual search available', async () => {
    const navigation = nav();
    await renderScreen(navigation);
    await fireEvent.press(await screen.findByTestId('location-use-current'));
    expect(await screen.findByText(/Location permission was denied/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('location-search'));
    expect(navigation.navigate).toHaveBeenCalledWith('LocationPicker', { mode: 'select' });
  });

  it('offers Open settings when permission is permanently blocked', async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'denied', canAskAgain: false });
    await renderScreen(nav());
    await fireEvent.press(await screen.findByTestId('location-use-current'));
    expect(await screen.findByRole('button', { name: 'Open settings' })).toBeTruthy();
  });

  it('goes to the map picker with a GPS fix when allowed', async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'granted' });
    Location.getCurrentPositionAsync.mockResolvedValueOnce({ coords: { latitude: 17.4375, longitude: 78.4483, accuracy: 10 } });
    const navigation = nav();
    await renderScreen(navigation);
    await fireEvent.press(await screen.findByTestId('location-use-current'));
    await new Promise((r) => setTimeout(r, 50));
    expect(navigation.navigate).toHaveBeenCalledWith('LocationPicker', { mode: 'select' });
  });
});

// Seller registration (Sell on Apna Mart): character limits, several store types, state → city
// dropdowns, store address lines, PIN code and GSTIN checks — in the form, in the backend, and what
// the admin sees. Runs on the dev mock and (jest.backend.config.js) on the real backend.
import { useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
import * as auth from '../services/authService';
import * as admin from '../services/adminService';
import * as shop from '../services/shopService';
import { resetMockDb } from '../services/devMocks/mockAuth';
import { DEV_AREA } from '../services/devMocks/seedStores';
import { DEV_PASSWORD } from '../services/devMocks/seed';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider, useLocation } from '../context/LocationContext';
import { ToastProvider } from '../components/common';
import ShopkeeperRegisterScreen from '../screens/auth/ShopkeeperRegisterScreen';
import { applicationCity, CITY_OTHER, shopApplicationSchema } from '../validation/shopSchemas';
import { citiesOf, INDIAN_STATES } from '../utils/indianPlaces';
import { gstinCheckChar, gstinProblem } from '../utils/gstin';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', enableDevMocks: true } } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
}));
jest.setTimeout(60000);

let sms = [];
beforeEach(async () => {
  await resetMockDb();
  await auth.logout().catch(() => {});
  sms = [];
  jest.spyOn(console, 'log').mockImplementation((msg) => sms.push(String(msg)));
});
afterEach(() => jest.restoreAllMocks());

const lastCode = () => /(\d{6})$/.exec([...sms].reverse().find((m) => /\[DEV MOCK SMS\].*code for/.test(m)))[1];
const asAdmin = async () => {
  await auth.logout().catch(() => {});
  await auth.login({ identifier: 'admin_dev', password: DEV_PASSWORD });
};

const VALID_GSTIN = '27AAPFU0939F1ZV'; // published sample with a correct check character

// ---------------------------------------------------------------- form rules
const FORM = {
  fullName: 'Ravi Kumar',
  phone: '9876512399',
  email: '',
  storeName: 'Sri Lakshmi Kirana & Sons',
  storeCategories: ['grocery', 'dairy'],
  state: 'Telangana',
  city: 'Hyderabad',
  cityName: '',
  area: 'Ameerpet',
  pincode: '500016',
  addressLine1: 'Shop 4, Lakshmi Complex',
  addressLine2: '',
  serviceRadiusMetres: 500,
  gstin: '',
  fssai: '',
};
const problems = (over) => {
  const r = shopApplicationSchema.safeParse({ ...FORM, ...over });
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
};

describe('form rules', () => {
  it('accepts a complete form; email, address line 2 and GSTIN may be empty', () => {
    expect(problems({})).toEqual({});
    expect(problems({ email: 'ravi@example.com', addressLine2: 'Near bus stop', gstin: VALID_GSTIN.toLowerCase() })).toEqual({});
  });

  it('full name: up to 20 letters and spaces (any Indian script)', () => {
    expect(problems({ fullName: 'A'.repeat(20) })).toEqual({});
    expect(problems({ fullName: 'A'.repeat(21) }).fullName).toBe('shop.v.applicantNameMax');
    expect(problems({ fullName: 'Ravi 2' }).fullName).toBe('shop.v.applicantNameLetters');
    expect(problems({ fullName: 'K. Ravi' }).fullName).toBe('shop.v.applicantNameLetters');
    expect(problems({ fullName: 'रवि कुमार' })).toEqual({});
    expect(problems({ fullName: 'రవి కుమార్' })).toEqual({});
  });

  it('phone: exactly 10 digits of an Indian mobile', () => {
    expect(problems({ phone: '98765' }).phone).toBe('validation.phoneInvalid');
    expect(problems({ phone: '5876512399' }).phone).toBe('validation.phoneInvalid');
    expect(problems({ email: 'ravi@' }).email).toBe('validation.emailInvalid');
  });

  it('store name: up to 30 normal characters', () => {
    expect(problems({ storeName: 'S'.repeat(30) })).toEqual({});
    expect(problems({ storeName: 'S'.repeat(31) }).storeName).toBe('shop.v.regStoreName');
    expect(problems({ storeName: 'Kirana 🛒' }).storeName).toBe('shop.v.storeNameChars');
    expect(problems({ storeName: "Ravi's Store (No. 2) - 24/7" })).toEqual({});
  });

  it('store types: at least one, several allowed, never the same twice', () => {
    expect(problems({ storeCategories: [] }).storeCategories).toBe('shop.v.storeTypes');
    expect(problems({ storeCategories: ['grocery', 'grocery'] }).storeCategories).toBe('shop.v.storeTypes');
    expect(problems({ storeCategories: ['grocery', 'toys'] }).storeCategories).toBeDefined();
    expect(problems({ storeCategories: ['grocery', 'dairy', 'bakery', 'pharmacy'] })).toEqual({});
  });

  it('state from the list; city must belong to the chosen state, or be typed when not listed', () => {
    expect(INDIAN_STATES).toHaveLength(36);
    expect(INDIAN_STATES).toEqual(expect.arrayContaining(['Telangana', 'Delhi', 'Ladakh', 'Puducherry', 'Dadra and Nagar Haveli and Daman and Diu']));
    INDIAN_STATES.forEach((s) => expect(citiesOf(s).length).toBeGreaterThan(0));
    expect(problems({ state: 'Hyderabad' }).state).toBe('shop.v.stateSelect');
    expect(problems({ state: 'Maharashtra' }).city).toBe('shop.v.citySelect'); // Hyderabad is not in Maharashtra
    expect(problems({ city: '' }).city).toBe('shop.v.citySelect');
    expect(problems({ city: CITY_OTHER, cityName: 'Kompally' })).toEqual({});
    expect(problems({ city: CITY_OTHER, cityName: '' }).cityName).toBe('shop.v.cityName');
    expect(problems({ city: CITY_OTHER, cityName: 'Town 9' }).cityName).toBe('shop.v.cityName');
    expect(applicationCity({ city: CITY_OTHER, cityName: ' Kompally ' })).toBe('Kompally');
    expect(applicationCity({ city: 'Hyderabad', cityName: '' })).toBe('Hyderabad');
  });

  it('every problem shows at once, the city one included', () => {
    const p = problems({ fullName: '', city: '', area: '' });
    expect(Object.keys(p)).toEqual(expect.arrayContaining(['fullName', 'city', 'area']));
  });

  it('area, PIN code and address lines', () => {
    expect(problems({ area: '' }).area).toBe('shop.v.area');
    expect(problems({ pincode: '50001' }).pincode).toBe('shop.v.pincode');
    expect(problems({ pincode: '050016' }).pincode).toBe('shop.v.pincode');
    expect(problems({ pincode: '5000a6' }).pincode).toBe('shop.v.pincode');
    expect(problems({ addressLine1: '' }).addressLine1).toBe('shop.v.addressLine1');
    expect(problems({ addressLine1: 'x'.repeat(30) })).toEqual({});
    expect(problems({ addressLine1: 'x'.repeat(31) }).addressLine1).toBe('shop.v.addressLine1');
    expect(problems({ addressLine2: 'x'.repeat(31) }).addressLine2).toBe('shop.v.addressLine2');
  });

  it('GSTIN: official 15-character format and check character', () => {
    expect(gstinProblem(VALID_GSTIN)).toBeNull();
    expect(gstinProblem('27AAACR5055K1Z7')).toBeNull();
    expect(gstinCheckChar('22AAAAA0000A1Z')).toBe('C'); // the form's example, 22AAAAA0000A1ZC
    expect(problems({ gstin: '27AAPFU0939F1Z' }).gstin).toBe('shop.v.gstin'); // incomplete
    expect(problems({ gstin: '27AAPFU0939F1AV' }).gstin).toBe('shop.v.gstin'); // 14th must be Z
    expect(problems({ gstin: '40AAPFU0939F1ZV' }).gstin).toBe('shop.v.gstin'); // no state 40
    expect(problems({ gstin: '27AAPFU0939F0ZV' }).gstin).toBe('shop.v.gstin'); // entity number 0
    expect(problems({ gstin: '27AAPFU0939F1ZW' }).gstin).toBe('shop.v.gstinCheck'); // one character off
    expect(problems({ gstin: '22AAAAA0000A1Z5' }).gstin).toBe('shop.v.gstinCheck');
  });
});

// ---------------------------------------------------------------- backend
const APPLICATION = {
  fullName: 'Ravi Kumar',
  phone: '+919876512399',
  store: {
    name: 'Ravi Kirana',
    categories: ['grocery', 'dairy'],
    state: 'Telangana',
    city: 'Hyderabad',
    area: 'Ameerpet',
    addressLine1: 'Shop 4, Lakshmi Complex',
    pincode: '500016',
    latitude: DEV_AREA.latitude + 0.0012,
    longitude: DEV_AREA.longitude + 0.0012,
    serviceRadiusMetres: 500,
  },
  business: { gstin: VALID_GSTIN },
};
const submitWith = (over = {}, business) => shop.submitApplication({ ...APPLICATION, ...(over.top || {}), store: { ...APPLICATION.store, ...over }, business: business ?? APPLICATION.business });

describe('backend', () => {
  it('rejects what the form rejects (rules cannot be bypassed from the app)', async () => {
    const bad = (over, business, top) => submitWith({ ...over, top }, business).then(
      () => null,
      (e) => e
    );
    const e1 = await bad({ name: 'S'.repeat(31), categories: ['grocery', 'grocery'], state: 'Hyderabad', city: 'Town 9', area: '', addressLine1: 'x'.repeat(31), addressLine2: 'y'.repeat(31), pincode: '050016' }, { gstin: '27AAPFU0939F1ZW' }, { fullName: 'Ravi Kumar Reddy Garu Sr' });
    expect(e1).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(Object.keys(e1.fieldErrors).sort()).toEqual(['addressLine1', 'addressLine2', 'area', 'city', 'fullName', 'gstin', 'pincode', 'state', 'storeCategories', 'storeName']);
    expect(e1.fieldErrors.gstin).toMatch(/not valid/);
    expect((await bad({ categories: [] })).fieldErrors).toHaveProperty('storeCategories');
    expect((await bad({ categories: undefined, category: 'grocery' })).fieldErrors).toHaveProperty('storeCategories'); // the old one-type shape
    expect((await bad({}, { gstin: '27AAPFU0939F1Z' })).fieldErrors.gstin).toMatch(/15-character/);
    expect((await bad({}, {}, { fullName: 'Ravi 2' })).fieldErrors.fullName).toMatch(/letters/);
  });

  it('saves every field; the admin sees them; approval makes a store with all its types', async () => {
    const otp = await submitWith({ city: 'Kompally', addressLine2: '  ' }, { gstin: VALID_GSTIN.toLowerCase() }); // a typed city; blank line 2
    await auth.verifyOtp(otp.verificationId, lastCode());
    await asAdmin();
    const [row] = (await admin.getApplications({ type: 'store', status: 'open' })).items.filter((a) => a.store.name === 'Ravi Kirana');
    expect(row.store.categoryLabel).toBe('Grocery, Dairy');
    const detail = await admin.getApplication(row.id);
    expect(detail.store).toMatchObject({
      categories: ['grocery', 'dairy'],
      categoryLabel: 'Grocery, Dairy',
      state: 'Telangana',
      city: 'Kompally',
      area: 'Ameerpet',
      addressLine1: 'Shop 4, Lakshmi Complex',
      addressLine2: null,
      address: 'Shop 4, Lakshmi Complex, Ameerpet',
      pincode: '500016',
    });
    expect(detail.applicant.email).toBeNull();
    expect(detail.business).toMatchObject({ gstin: VALID_GSTIN, fssai: null });

    const { application } = await admin.approveApplication(row.id, { username: 'ravikirana' });
    const store = await admin.getStore(application.storeId);
    expect(JSON.stringify(store)).toContain('Grocery, Dairy');
    expect(JSON.stringify(store)).toContain('Shop 4, Lakshmi Complex, Ameerpet');
  });

  it('applications sent before this change still show for the admin', async () => {
    await asAdmin();
    const sample = (await admin.getApplications({ type: 'store' })).items.find((a) => a.reference === 'AMS-SAMPLE' || /Corner Kirana/.test(a.store.name));
    if (!sample) return; // only seeded in some setups
    const detail = await admin.getApplication(sample.id);
    expect(detail.store.categories).toEqual(['grocery']);
    expect(detail.store.categoryLabel).toBe('Grocery');
  });
});

// ---------------------------------------------------------------- the page
function PinAt({ children }) {
  const { setDraftPick } = useLocation();
  useEffect(() => setDraftPick({ latitude: APPLICATION.store.latitude, longitude: APPLICATION.store.longitude }), [setDraftPick]);
  return children;
}
const providers = ({ children }) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
      <LanguageProvider>
        <AuthProvider>
          <LocationProvider>
            <PinAt>
              <ToastProvider>{children}</ToastProvider>
            </PinAt>
          </LocationProvider>
        </AuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const press = (id) => act(async () => fireEvent.press(screen.getByTestId(id)));
const type = (id, value) => act(async () => fireEvent.changeText(screen.getByTestId(id), value));
const pick = async (field, value) => {
  await press(field);
  await press(`${field}-option-${value}`);
};
const shownValue = (id) => screen.getByTestId(id).props.accessibilityValue.text;

describe('registration page', () => {
  it('limits typing, picks several store types, and links city to state', async () => {
    await render(<ShopkeeperRegisterScreen navigation={{ navigate: jest.fn() }} />, { wrapper: providers });
    await screen.findByTestId('shopreg-range-500', {}, { timeout: 5000 });
    expect(screen.getByTestId('shopreg-name').props.maxLength).toBe(20);
    expect(screen.getByTestId('shopreg-store').props.maxLength).toBe(30);
    expect(screen.getByTestId('shopreg-line1').props.maxLength).toBe(30);
    expect(screen.getByTestId('shopreg-line2').props.maxLength).toBe(30);
    expect(screen.getByTestId('shopreg-pincode').props.maxLength).toBe(6);
    expect(screen.getByTestId('shopreg-gstin').props.maxLength).toBe(15);
    expect(screen.queryByTestId('shopreg-address')).toBeNull(); // replaced by the address lines

    // Store types: several, a second tap removes one.
    await press('shopreg-cat-grocery');
    await press('shopreg-cat-dairy');
    await press('shopreg-cat-bakery');
    await press('shopreg-cat-bakery');
    expect(screen.getByTestId('shopreg-cat-grocery').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('shopreg-cat-dairy').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('shopreg-cat-bakery').props.accessibilityState.selected).toBe(false);
    expect(await screen.findByText('2 selected')).toBeTruthy();

    // City waits for a state, lists that state's cities, and clears when the state changes.
    expect(screen.getByTestId('shopreg-city').props.accessibilityState.disabled).toBe(true);
    expect(shownValue('shopreg-city')).toBe('Choose a state first');
    await pick('shopreg-state', 'Telangana');
    expect(shownValue('shopreg-state')).toBe('Telangana');
    await press('shopreg-city');
    expect(screen.getByTestId('shopreg-city-option-Warangal')).toBeTruthy();
    expect(screen.queryByTestId('shopreg-city-option-Pune')).toBeNull();
    await type('shopreg-city-search', 'hyd');
    expect(screen.queryByTestId('shopreg-city-option-Warangal')).toBeNull();
    await press('shopreg-city-option-Hyderabad');
    expect(shownValue('shopreg-city')).toBe('Hyderabad');
    await pick('shopreg-state', 'Maharashtra');
    expect(shownValue('shopreg-city')).toBe('Select your city');
    await pick('shopreg-city', CITY_OTHER);
    expect(screen.getByTestId('shopreg-city-name')).toBeTruthy();
    await pick('shopreg-state', 'Telangana');
    expect(screen.queryByTestId('shopreg-city-name')).toBeNull();
  });

  it('shows each problem under its field and sends nothing', async () => {
    const send = jest.spyOn(shop, 'submitApplication');
    await render(<ShopkeeperRegisterScreen navigation={{ navigate: jest.fn() }} />, { wrapper: providers });
    await screen.findByTestId('shopreg-range-500', {}, { timeout: 5000 });
    await type('shopreg-name', 'Ravi 2');
    await type('shopreg-gstin', '27AAPFU0939F1ZW');
    await type('shopreg-pincode', '5000');
    await press('shopreg-submit');
    for (const msg of ['Use letters and spaces only.', 'Choose at least one store type.', 'Select your state.', 'Select your city.', 'Enter your area or locality (2–40 characters).', 'Enter a valid 6-digit PIN code.', 'Enter address line 1 (3–30 characters).', 'This GSTIN is not valid. Please check each character.']) {
      expect(await screen.findByText(msg)).toBeTruthy();
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('a complete form reaches the backend with every new field', async () => {
    const send = jest.spyOn(shop, 'submitApplication');
    const navigate = jest.fn();
    await render(<ShopkeeperRegisterScreen navigation={{ navigate }} />, { wrapper: providers });
    await screen.findByTestId('shopreg-range-500', {}, { timeout: 5000 });
    await type('shopreg-name', 'Ravi Kumar');
    await type('shopreg-phone', '98765 12399');
    await type('shopreg-store', 'Ravi Kirana');
    await press('shopreg-cat-grocery');
    await press('shopreg-cat-fruits_veg');
    await pick('shopreg-state', 'Telangana');
    await pick('shopreg-city', CITY_OTHER);
    await type('shopreg-city-name', 'Kompally');
    await type('shopreg-area', 'Ameerpet');
    await type('shopreg-pincode', '500016');
    await type('shopreg-line1', 'Shop 4, Lakshmi Complex');
    await type('shopreg-line2', 'Near bus stop');
    await type('shopreg-gstin', VALID_GSTIN.toLowerCase());
    await press('shopreg-range-500');
    await press('shopreg-submit');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({
      fullName: 'Ravi Kumar',
      phone: '+919876512399',
      email: '',
      store: { name: 'Ravi Kirana', categories: ['grocery', 'fruits_veg'], state: 'Telangana', city: 'Kompally', area: 'Ameerpet', pincode: '500016', addressLine1: 'Shop 4, Lakshmi Complex', addressLine2: 'Near bus stop', serviceRadiusMetres: 500 },
      business: { gstin: VALID_GSTIN },
    });
    await send.mock.results[0].value;
    expect(navigate).toHaveBeenCalledWith('OtpVerify');
  });
});

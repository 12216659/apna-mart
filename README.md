# SamiBaz

Hyperlocal grocery app: customers order from trusted shops within 500 m, for home delivery or store pickup.
One app, four roles: **Customer**, **Shopkeeper**, **Delivery partner**, **Admin**.

- **Stack:** Expo SDK 58 · React Native · React Navigation · TanStack Query · i18next (English / हिन्दी / తెలుగు)
- **Backend:** Supabase Postgres + one Edge Function (`supabase/`). The same code also runs on your computer with no account (`npm run dev` in `supabase/`). Without any server the app can still use the built-in **offline mock** (`frontend/src/services/devMocks`), whose data stays on one device.

## Requirements

- Node.js LTS and npm
- Expo Go on your phone (Android / iOS), or a web browser
- Optional: Android Studio emulator, Maestro (for E2E flows)

## Setup

```bash
cd frontend
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

Keep these values in `.env` for development:

```
APP_ENV=development
ENABLE_DEV_MOCKS=true      # use the built-in mock backend
ENABLE_DEV_TOOLS=true
```

Never put secrets in `.env`: everything in it ends up inside the app bundle.

## Choose the backend

| | `frontend/.env` | Data |
|---|---|---|
| Offline mock | `ENABLE_DEV_MOCKS=true` | This device only: an admin change is **not** seen on another device |
| Local server | `ENABLE_DEV_MOCKS=false`, `API_URL=http://localhost:54330/api/v1` (on a phone use the computer's IP address) | Shared by every browser and phone using this server |
| Supabase | `ENABLE_DEV_MOCKS=false`, `API_URL=https://<project-ref>.supabase.co/functions/v1/api/v1` | Shared, real |

After changing `.env`, restart with `npx expo start --clear`; otherwise the old values stay in the bundle.

**Local server**

```bash
cd supabase
npm install
npm run dev                # http://localhost:54330/api/v1 – login and order codes are printed here
npm run dev -- --reset     # start again from the sample data
```

**Supabase** (once per computer: `npx supabase login`)

```bash
cd supabase
npm run deploy             # new migrations + the API function
npm run deploy -- --sample # also the sample catalogue and pictures (no accounts)
npm run create-admin       # asks for name, phone, username and password in the terminal
npm run create-admin -- --reset   # forgotten admin password: sets a new one
```

Push notifications are ready but off: after adding the EAS project ID and push credentials, run `npx supabase secrets set EXPO_PUSH_ENABLED=true`.

Set `SUPABASE_PROJECT_REF` to use another project. `app.platform_settings.log_sms` and `test_payments` are development switches; both stay **off** on a live project.

## Run

```bash
npx expo start          # scan the QR code with Expo Go
npx expo start --web    # run in the browser
npm run android         # Android emulator
```

> On web, the login survives a page reload and ends when the tab is closed.

## Test accounts (development only)

These accounts exist only in the offline mock and the local server, never on Supabase. They are not real credentials.
Log in with the **username or the phone number**.

**Password for every account: `Test@1234`**

| Role | Username | Phone | Notes |
|---|---|---|---|
| Customer | `customer_dev` | +91 90000 00001 | Places orders |
| Shopkeeper | `shop_dev` | +91 90000 00002 | Owns **Fresh Mart Supermarket**; order from this store to test the shop panel |
| Shopkeeper (pending) | `shop_pending` | +91 90000 00003 | Waiting for admin approval |
| Delivery partner | `rider_dev` | +91 90000 00004 | Go online to see delivery requests within 3 km |
| Delivery partner (pending) | `rider_pending` | +91 90000 00006 | Waiting for admin approval |
| Admin | `admin_dev` | +91 90000 00005 | Products, shopkeepers, delivery partners, customers, reports, settings |

Customers log in with **mobile number + OTP**; tap **Use username and password** for the password form. Sign-up and login OTPs, plus every delivery or pickup code, are printed in the **Metro console** as `[DEV MOCK] …`. The local server prints them in its own terminal. A live backend never logs codes.

**For now phone codes are not checked:** any 6 digits work for sign-up, login, password reset and account changes, on the live site too once deployed, and no SMS is sent. Admin numbers still need the real code. Delivery and pickup codes are still checked. Before launch, follow `docs/WHATSAPP_CODES.md` (codes on WhatsApp, then `CHECK_LOGIN_CODES=true`), and set `checkCodes` to true in `frontend/src/services/devMocks/mockAuth.js`.

## Order flows to try

**Home delivery**
1. Customer orders from Fresh Mart with Home Delivery and sees a **Delivery OTP**.
2. Shopkeeper: Accept → Start preparing → **READY FOR PICKUP**.
3. Delivery partner goes online, accepts, taps **COLLECT ORDER**, then **VERIFY DELIVERY OTP** with the customer's code → Delivered.

**Store pickup**
1. Customer orders with Store Pickup, picks a time, pays by UPI (dev builds show **Simulate successful payment**; no money moves) and sees a **STORE PICKUP OTP**.
2. Shopkeeper: Accept → Start preparing → **READY FOR PICKUP**.
3. Shopkeeper taps **VERIFY CUSTOMER PICKUP OTP** and enters the customer's code → **CONFIRM COLLECTION** → Collected.

## Checks

```bash
npm test        # Jest unit / integration / screen tests
npm run test:backend  # the same suites against the real backend code (run npm install in supabase/ first)
npm run lint    # ESLint
npm run qa      # i18n key parity, no raw hex colours, no duplicate testIDs
cd ../supabase && npm test   # backend rules: access control, suspension, admin endpoints
```

Maestro E2E flows are in `frontend/maestro/`. See `docs/TESTING.md`.

## Project layout

```
docs/                     architecture, API contract, design system, roadmap, testing
frontend/
  src/screens/            customer · shopkeeper · delivery · admin · shared
  src/components/         shared UI
  src/hooks/              data hooks (TanStack Query)
  src/services/           API layer (screens → hooks → services → apiClient)
  src/services/devMocks/  dev-only mock backend
  src/i18n/               en.json · hi.json · te.json
  src/theme/              colours, type, spacing (brand green #159447)
supabase/
  migrations/             database schema
  functions/api/          the API (Edge Function)
  seed/                   sample catalogue and local sample accounts
  dev/  scripts/  tests/  local server · deploy and create-admin · backend tests
```

## Before launch

- Deploy the backend, create your admin, and build the app with `ENABLE_DEV_MOCKS=false`.
- Connect WhatsApp for OTPs (steps in `docs/WHATSAPP_CODES.md`), and your PhonePe account for UPI / card (steps in `docs/PAYMENTS.md`; online payment stays off until then).
- Replace the free development map and geocoding services (OpenFreeMap, Photon) with production providers, and add a routing provider (travel times are distance-based estimates today).
- Add the EAS project ID; make a development build for push notifications and the native map.
- Have native speakers review the Hindi and Telugu strings; finalise the legal text and support contacts.

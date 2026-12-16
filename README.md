# APNA MART

Hyperlocal grocery app: customers order from trusted shops within 500 m, for home delivery or store pickup.
One app, four roles: **Customer**, **Shopkeeper**, **Delivery partner**, **Admin**.

- **Stack:** Expo SDK 58 · React Native · React Navigation · TanStack Query · i18next (English / हिन्दी / తెలుగు)
- **Backend:** not built yet. In development the app runs on a built-in **dev mock backend** (`frontend/src/services/devMocks`) that follows `docs/API_CONTRACT_DRAFT.md`. Its data is stored on the device (localStorage on web, AsyncStorage on phone).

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

## Run

```bash
npx expo start          # scan the QR code with Expo Go
npx expo start --web    # run in the browser
npm run android         # Android emulator
```

> On web, a page reload logs you out (tokens aren't kept on web). Log in again and move around inside the app.

## Test accounts (development only)

These accounts exist only in the dev mock backend. They are not real credentials.
Log in with the **username or the phone number**.

**Password for every account: `Test@1234`**

| Role | Username | Phone | Notes |
|---|---|---|---|
| Customer | `customer_dev` | +91 90000 00001 | Places orders |
| Shopkeeper | `shop_dev` | +91 90000 00002 | Owns **Fresh Mart Supermarket**; order from this store to test the shop panel |
| Shopkeeper (pending) | `shop_pending` | +91 90000 00003 | Waiting for admin approval |
| Delivery partner | `rider_dev` | +91 90000 00004 | Go online to see delivery requests within 3 km |
| Delivery partner (pending) | `rider_pending` | +91 90000 00006 | Waiting for admin approval |
| Admin | `admin_dev` | +91 90000 00005 | Approvals, stores, people, orders, reports, settings |

Customers log in with **mobile number + OTP**; tap **Use username and password** for the password form. Sign-up and login OTPs, plus every delivery or pickup code, are printed in the **Metro console** as `[DEV MOCK] …`. Only the dev mock does this; a real backend never logs codes.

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
npm run lint    # ESLint
npm run qa      # i18n key parity, no raw hex colours, no duplicate testIDs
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
```

## Before launch

- Build the real backend; switch off `ENABLE_DEV_MOCKS`.
- Connect an SMS gateway for OTPs and a payment gateway for UPI / card, including refunds (rules in `docs/API_CONTRACT_DRAFT.md` › Payments).
- Replace the free development map and geocoding services (OpenFreeMap, Photon) with production providers, and add a routing provider (travel times are distance-based estimates today).
- Add the Google OAuth client IDs and the EAS project ID; make a development build for push notifications and the native map.
- Have native speakers review the Hindi and Telugu strings; finalise the legal text and support contacts.

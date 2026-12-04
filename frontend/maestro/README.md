# Maestro end-to-end flows (F12)

These flows drive the real app (a dev build or Expo Go) through the dev mock backend
(`enableDevMocks: true`), the same fake users every Jest test uses
(`src/services/devMocks/seed.js`): `customer_dev`, `shop_dev`, `rider_dev`, `admin_dev`,
all with password `Test@1234`.

## Install (one-time, not done on this machine)

```powershell
iwr https://get.maestro.mobile.dev -useb | iex
```

This needs Java (`java -version`) and either an Android emulator/device with the app installed,
or an iOS simulator. See https://maestro.mobile.dev/getting-started/installing-maestro.

## Before running

1. Start the app with the dev mock backend (e.g. `npx expo start` → open in Expo Go, or your
   `ApnaMart_Phone` emulator) and leave it on the **Login** screen — every flow's first step
   assumes that, and every flow ends by logging out again so the next one can assume it too.
2. `resetMockDb()` only runs inside Jest — on a real device the dev mock's data persists in
   AsyncStorage across runs. If an earlier flow left data behind (e.g. a cancelled test order),
   either reinstall/clear the app's storage, or ignore the extra rows — the flows below only
   check for what they themselves create, not that lists are empty.

## Run

```powershell
maestro test maestro/flows/01-customer-order.yaml
maestro test maestro/flows/02-shop-fulfils-order.yaml
maestro test maestro/flows/03-delivery-completes-order.yaml
maestro test maestro/flows/04-admin-approves-partner.yaml
```

Or the whole folder — the numeric prefixes keep them in this order, which matters because
`02-shop-fulfils-order.yaml` needs the order `01-customer-order.yaml` just placed:

```powershell
maestro test maestro/flows/
```

`03-delivery-completes-order.yaml` and `04-admin-approves-partner.yaml` are self-contained (each
creates whatever it needs), so they also run fine on their own, in any order, as long as the app
is on the Login screen first.

## Notes

- Selectors use `testID`s from the app where one exists, and visible text otherwise. Store and
  product names come from `src/services/devMocks/seedStores.js` — if you change the seed data,
  update the flows' text selectors to match.
- The delivery code (`rider-otp` in `03-delivery-completes-order.yaml`) is only ever shown to the
  customer, so the dev mock just logs it ("[DEV MOCK] delivery code for order AM... : ####")
  instead of putting it on screen. Maestro can't read that on iOS, so on iOS run that flow by
  hand and paste the real code at the `inputText: "0000"` step. On Android, grab it with:
  ```
  adb logcat -d | grep "DEV MOCK" | grep "delivery code" | tail -1
  ```
- `03-delivery-completes-order.yaml`'s address step searches a live geocoder (whatever
  `GEOCODER_URL`/`.env` points at), so it needs the device to be online, and "tap the first
  result" can pick a different address than you expect — check the picked address card before
  confirming, or replace that step with the address you actually want to test.
- These flows are written but have not been run — Maestro isn't installed on this PC. Run them
  after installing Maestro, and fix up any selector that doesn't match what you see on screen.

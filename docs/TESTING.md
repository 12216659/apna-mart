# Testing (F12)

Three layers. Run them in this order when checking a change before a commit.

## 1. Unit + integration tests — Jest (`frontend/`)

```powershell
npm test
```

Runs against the dev mock backend (`src/services/devMocks`), never a real server. Suites in
`src/__tests__/`:

- Flow suites (one per phase: auth, location, catalog/cart, checkout/orders, tracking,
  favourites/details, shopkeeper, delivery, admin, notifications) call the **service** layer
  directly (`authService`, `orderService`, …) to check the dev mock enforces the backend contract
  correctly — eligibility rules, idempotent order placement, stock changes, state-machine
  transitions, 403/404/409 responses, etc.
- `components.test.js`, `foundations.test.js`, `authScreens.test.js`, `nativeStyles.test.js`,
  `webMap.test.js` check individual components and cross-platform styling.
- **`screensSmoke.test.js`** (F12) renders **every screen** in the app, signed in as whichever
  role can reach it (customer, shopkeeper, delivery, admin, signed-out), and fails if a screen:
  - throws while rendering or logs a React error,
  - shows a raw translation key (e.g. `notifSettings.title`) instead of real text — catches a
    screen using a key that was never added to `en.json`,
  - renders no text at all.

  It also re-renders a core set of customer screens in Telugu and Hindi, to catch a key that
  exists in `en.json` but was never added to `te.json` / `hi.json` (the separate i18n-parity
  check below catches the reverse: a key present in one language but missing from the others).

## 2. Static QA checks (`frontend/scripts/qa-checks.js`)

```powershell
npm run qa
```

No simulator or server needed — these are checks over the source files themselves:

1. **i18n key parity** — `en.json`, `te.json`, `hi.json` have exactly the same keys.
2. **Every `t('literal.key')` used in code exists in `en.json`** (accounts for i18next
   pluralization suffixes — `_one`/`_other`/etc). This is what caught two real gaps during F12:
   `AdminCatalogueScreen.js` and `ShopProductsScreen.js` were each using several keys that had
   never been added to any of the three language files, so those screens were showing raw keys
   like `admin.cat.moveUp` instead of real text. Both are fixed; this check now passes.
   (It can't check a key built from a template literal, e.g. `` `admin.reasons.${k}` `` — that's
   what `screensSmoke.test.js` is for.)
3. **No hard-coded hex colour outside `src/theme`** — the redesign's point was one source of
   truth for colour; this is what caught two pressed-state colours hard-coded in `Button.js`
   (now `colors.dangerDark` / `colors.accentDark`).
4. **No static `testID` reused across two different files** — catches a copy-pasted row that
   forgot to make its id unique; a dynamic id (`` `cat-${id}` ``) is fine and excluded.
5. **Every screen file exports at least one component.**

Add a new check here, not as a one-off script, whenever you find a class of mistake that's
mechanical to catch (the two i18n bugs above are the model: a QA check should have caught them
sooner than a user noticing a raw key on screen).

## 3. End-to-end — Maestro (`frontend/maestro/`)

Drives the real app (a dev build, or Expo Go for screens that don't need native modules) through
one full user journey per role. **Not installed on this machine** — see
[`maestro/README.md`](../frontend/maestro/README.md) for installing Maestro and running the
flows, and for what each one does. They're written against the app's current `testID`s and the
dev mock's seeded users, but **have not actually been run** (no Maestro here), so expect to fix a
selector or two the first time you run them on a real device.

| Flow | Covers |
|---|---|
| `01-customer-order.yaml` | Login → browse a store → add items → pickup checkout → order confirmation → logout |
| `02-shop-fulfils-order.yaml` | Shop accepts/prepares/readies the order from the flow above → logout |
| `03-delivery-completes-order.yaml` | Self-contained: customer places a delivery order → shop readies it → rider accepts, picks up, verifies the delivery code, delivers → logout |
| `04-admin-approves-partner.yaml` | Admin approves the seeded pending delivery-partner application → logout |

The numeric prefixes keep `maestro test maestro/flows/` running them in the order the chain
needs; each flow ends by logging out so the next one can assume the Login screen.

## What's not covered yet

- **Accessibility pass** (screen reader labels, contrast in both themes beyond the colour-token
  check above, dynamic type) — not done in F12; worth its own pass before F13's store-release prep.
- **Native-only behaviour** (MapLibre, Google Sign-In, push notifications, foreground location) —
  Jest mocks these out; only Maestro on a real dev build exercises the real native modules, and
  that hasn't been run yet (see above).
- **Load/performance testing** — out of scope for this app's size so far.

## Against the real backend

- `cd frontend && npm run test:backend` starts `supabase/dev/server.mjs --test` (in memory, port 54331) and runs the app's API and screen suites on it instead of the mock. Output appears at the end (about 7 minutes).
- `cd supabase && npm test` covers the backend's own rules: role checks on every admin endpoint, suspension effects, validation, audit trail.
- `adminPanel.test.js` checks that admin changes reach customers, shops and partners; it runs in both modes.

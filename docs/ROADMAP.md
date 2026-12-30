# APNA MART – Frontend Roadmap & F0 Report

## F0 findings (repo inspection)
- Folder contains **only** `Screenshot 2026-12-02 131206.png`. No code, no `package.json`, not a git repository.
- `APNA_MART_BACKEND_PROMPT.md` and `docs/API_CONTRACT.md` are **not present** here (also searched the Desktop – not found).
- Toolchain: Node v24.13.0, npm 11.21.2, git 2.45.1 – sufficient for Expo.

## Status
- **F0** – approved.
- **F4** – done (awaiting approval). Home (reference centre phone), Categories (reference left phone), Stores tab with filters, Search (recent/popular, products/stores, in-stock, sort, pagination), Store details (info, delivery/pickup choice, in-store search, category tabs, product grid, product sheet, cart bar), backend cart with one-store rule + "Replace cart?" dialog. 92 tests pass; flows checked in the browser. Cart screen/checkout remain F6.
- **F3** – done. Location gate for customers, permission screen (granted/denied/blocked/GPS off), map picker (MapLibre native + maplibre-gl web, centre pin, search, GPS button), reverse geocoding, backend 500 m serviceability display, saved addresses (list/add/edit/delete/default/select). Dev providers: OpenFreeMap tiles + Photon geocoding (free community services – replace before launch). 80 tests pass; flow checked in the browser. Native map not run on a device (needs a development build).
- **F2** – done. Splash animation, 3-page onboarding, landing, login, signup (live username check), phone OTP (timers, attempts, resend), forgot/reset password, pending-approval gate for shopkeeper/delivery, basic customer profile + logout, role routing. Backend not built yet → runs against the dev-only mock (`frontend/src/services/devMocks`) implementing `docs/API_CONTRACT_DRAFT.md`. Google Sign-In: button + adapter in place, **not active** (needs OAuth client IDs + dev build). 65 tests pass; journeys checked in the browser.
- **F1** – done. Expo SDK 58 / React Native 0.88 / React Navigation 7. Verified: 34 unit+component tests pass, ESLint clean (incl. layer rules), `expo-doctor` 20/20, Android + iOS + web bundles export, web run checked at phone and desktop widths in en/te. **Not verified on a real Android/iOS device or simulator** (none on this machine).

## Phases
| Phase | Deliverable | Exit criteria |
|---|---|---|
| F0 | Docs: architecture, screen inventory, journeys, design system, roadmap | **Your approval** |
| F1 | `git init`, Expo app scaffold (latest stable SDK), folder structure, env/eas config, theme, fonts, i18n (en/te/hi), apiClient, storageService, empty providers, all 4 role navigators with placeholder screens, ESLint layer rules, Jest + RNTL, all shared components + a component gallery screen (dev only) | App boots on Android + iOS (dev build/simulator) + web; lint + unit tests pass |
| F2 | Splash, onboarding, landing, login, signup, OTP, forgot password, Google sign-in, session restore, role routing | Journeys run against real backend |
| F3 | Location permission, MapLibre map + draggable pin, geocoding adapter, address list/form, eligibility | Works with permission granted and denied |
| F4 | Home, search, categories, nearby stores, store details, store product listing | 500 m notice + empty states verified |
| F5 | Product details, filters, favourites | Favourites survive location change (out-of-range items flagged, not hidden) |
| F6 | Cart, store-switch dialog, address selection, delivery/pickup, checkout, COD, idempotent place-order, confirmation, basic My Orders | No duplicate orders on retry ✔ (same Idempotency-Key per attempt; tested) |
| F7 | Shopkeeper app | Only backend-listed order actions shown; stock never negative (tested) |
| F8 | Delivery partner app | Code never sent to partner; one delivery at a time; location only while online (tested) |
| F9 | Order details, live tracking (socket + polling), delivery OTP, completion | Polling built + tested; socket waits for backend SOCKET_URL |
| F10 | Admin interface (responsive web + mobile) | Approvals, stores, partners, customers, orders, reports, settings done; catalogue = F10b |
| F11 | Push notifications, full localisation, notification preferences | |
| F12 | Component, integration and E2E tests (Maestro for mobile E2E), QA pass | |
| F13 | EAS builds, production API URL, store release prep | |

## What I need from you before / during F1–F2
1. **Backend contract** – the `APNA_MART_BACKEND_PROMPT.md` / `docs/API_CONTRACT.md`, and whether the backend is running (URL). Without it, F2+ can only run against a dev-only mock layer.
2. **Map provider** – a MapLibre style/tile URL (e.g. MapTiler, Stadia, or self-hosted), a geocoding provider (e.g. Nominatim self-hosted, MapTiler, LocationIQ) and a routing provider (self-hosted OSRM/Valhalla, GraphHopper, ORS) with keys. Needed from F3.
3. **Google OAuth client IDs** (Android, iOS, Web) – needed for Google Sign-In in F2.
4. **Expo account + EAS project** – needed for dev builds (MapLibre doesn't run in Expo Go) and F13; Apple developer account for iOS builds.
5. Brand assets: logo (SVG/PNG), any illustrations for onboarding/landing; otherwise I will create simple vector placeholders in the brand colours and mark them for replacement.

## Open questions (see also DESIGN_SYSTEM.md §1e)
- Q1 Repo layout: put `frontend/` and `docs/` directly in this folder (recommended), or create an `apna-mart/` subfolder?
- Q2 Customer tabs: prompt's (Home, Stores, Orders, Favourites, Profile) or the image's (…Location…)?
- Q3 Back button position on details screens: left (recommended) or right as in the image?
- Q4 Font: Urbanist (closest to image) + Noto Telugu/Devanagari fallbacks?
- Q5 Admin: Expo web in the same app (recommended per prompt) vs separate web app?
- Q6 OK to use TanStack Query inside hooks for caching/retry/pagination?
- Q7 Web admin token storage: needs backend httpOnly refresh cookie support (SecureStore isn't available on web). Until then the web session is in the tab's `sessionStorage`: it survives a reload and ends with the tab.

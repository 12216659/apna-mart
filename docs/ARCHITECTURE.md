# APNA MART – Frontend Architecture (F0, awaiting approval)

Repository layout (this folder is the repo root):
```
Apna-Mart cauld/
  frontend/      ← Expo app (structure exactly as in the master prompt §2A-B)
  docs/          ← ARCHITECTURE.md, SCREEN_INVENTORY.md, DESIGN_SYSTEM.md, USER_JOURNEYS.md, ROADMAP.md, API_CONTRACT.md (from backend – missing)
```

## 1. Layers (one-direction dependencies)

```
┌──────────────────────────────────────────────────────────────────┐
│ SCREENS  (src/screens/<role>/...)   render state, call hooks       │
│   uses ▼   components/ (presentational only, no data access)       │
├──────────────────────────────────────────────────────────────────┤
│ HOOKS + CONTEXT  (src/hooks, src/context)                          │
│   loading/error/empty/success state, pagination, caching, sockets  │
├──────────────────────────────────────────────────────────────────┤
│ SERVICES  (src/services/*Service.js)  pure async fns, 1 per API grp │
├──────────────────────────────────────────────────────────────────┤
│ API CLIENT (src/services/apiClient.js)                             │
│   base URL from config/env.js · Bearer token · 1× refresh on 401 → │
│   forced logout · Idempotency-Key header support · normalised      │
│   error { code, message, fieldErrors } · timeout · dev mock switch │
├──────────────────────────────────────────────────────────────────┤
│ BACKEND  /api/v1/*   +  Socket.IO  (source of truth)               │
└──────────────────────────────────────────────────────────────────┘
Side adapters used by services/hooks only:
  storageService (SecureStore tokens / AsyncStorage flags) · locationService (expo-location +
  geocoder adapter) · routingService (route/ETA adapter) · socketService · pushService
```
Rules enforced by an ESLint `no-restricted-imports` config in F1: `screens` may not import `apiClient`/`axios`; `services` may not import from `screens`, `components`, `context` or `hooks`; `components` may not import `services`.

## 2. Runtime flow

```
App.js
 └─ ErrorBoundary
    └─ SafeAreaProvider / GestureHandlerRoot / ThemeProvider
       └─ LanguageProvider → AuthProvider → LocationProvider → CartProvider → NotificationProvider
          └─ NavigationContainer(linking) → RootNavigator
                 ├─ booting                → SplashScreen
                 ├─ !onboarded             → OnboardingNavigator
                 ├─ !authenticated         → AuthNavigator
                 ├─ role = customer        → CustomerNavigator
                 ├─ role = shopkeeper      → ShopkeeperNavigator (approval-gated)
                 ├─ role = delivery        → DeliveryNavigator   (approval-gated)
                 └─ role = admin           → AdminNavigator
```
Only one role navigator is ever mounted (conditional rendering, not `navigate()`), so a role cannot reach another role's routes even via deep link. Unknown role → logout.

## 3. Navigation tree per role

**AuthNavigator (stack):** Splash · Onboarding(3 pages) · Landing · Login · Signup · OtpVerify · ForgotPassword · ResetPassword · ShopkeeperRegister · DeliveryRegister · AdminLogin (web only entry)

**CustomerNavigator**
```
Stack
 ├─ Tabs (custom TabBar)
 │   ├─ HomeStack: Home
 │   ├─ StoresStack: Categories · NearbyStores
 │   ├─ OrdersStack: MyOrders
 │   ├─ FavouritesStack: Favourites
 │   └─ ProfileStack: Profile · EditProfile · Language · NotificationSettings · Help · Legal
 └─ Shared modal/stack screens (above tabs):
     LocationPicker · AddressList · AddressForm · Search · StoreDetails · ProductDetails ·
     Cart · Checkout · OrderConfirmation · OrderDetails · OrderTracking · DeliveryOtp ·
     DeliverySuccess · Notifications
```
**ShopkeeperNavigator:** PendingApproval (if not approved) | Tabs: Dashboard · Orders · Products · Inventory · More(Earnings, StoreSettings) + stack: OrderDetails · ProductForm · StockHistory · StoreProfileEdit · Hours · DeliveryConfig

**DeliveryNavigator:** PendingApproval | Tabs: Dashboard · Assigned · History · Profile + stack: AssignmentDetails · Navigation · PickupConfirm · DeliveryOtpEntry · CompletionResult

**AdminNavigator (responsive):** Drawer (permanent sidebar ≥ 1024 px, slide-in < 1024 px): Dashboard · Banners · Products & Categories · Shopkeepers · Delivery partners · Customers · Reports · Settings + detail pages (user, store, product, application, single order).

`linking.js`: `apnamart://order/:id`, `apnamart://store/:id`, `apnamart://product/:id`, web paths for admin. Push-notification taps resolve through the same linking config and are ignored if the target belongs to another role.

## 4. Context / state map

| Context | Holds | Persisted where | Written by |
|---|---|---|---|
| LanguageContext | `lang` (en/te/hi), `t()` | AsyncStorage | Profile › Language |
| AuthContext | `status` (booting/anon/authed), `user`, `role`, `approvalStatus`, `login/logout/restore` | tokens → **SecureStore** only; nothing else | authService |
| LocationContext | `selected {lat,lng,label,addressId}`, `permission`, `setLocation` | AsyncStorage (non-sensitive coords+label) | LocationPicker, AddressList |
| CartContext | server cart mirror, `itemCount`, `storeId`, `add/update/remove/clear`, `pendingStoreSwitch` | none (server is truth) | cartService |
| NotificationContext | `unreadCount`, push token, foreground handler, de-dup by notification id | none | pushService, notificationService |
| ThemeContext | tokens (light only at launch) | – | – |

Server data (stores, products, orders) lives in hooks (`useStores`, `useOrder`, `usePagination`…) with an in-memory cache keyed by request + location. **Proposed** small addition: TanStack Query as the hook-level cache (retry, refetch-on-focus, pagination). It sits inside hooks only and does not change the layer rules – **Question Q6**.

## 5. Service → endpoint map (PROPOSED – backend contract not found)

`docs/API_CONTRACT.md` and `APNA_MART_BACKEND_PROMPT.md` do **not exist** in this folder. The map below is my assumption of REST shapes; every line must be confirmed against the real contract before F2. Nothing will be mocked silently.

| Service | Endpoints (all `/api/v1`) |
|---|---|
| authService | POST `/auth/register` · POST `/auth/login` · POST `/auth/google` · POST `/auth/otp/send` · POST `/auth/otp/verify` · POST `/auth/refresh` · POST `/auth/logout` · POST `/auth/password/forgot` · POST `/auth/password/reset` · GET `/auth/check-username?u=` |
| userService | GET/PATCH `/users/me` · POST `/users/me/avatar` · PATCH `/users/me/preferences` |
| addressService | GET/POST `/addresses` · PATCH/DELETE `/addresses/:id` · POST `/addresses/:id/default` · POST `/addresses/eligibility` |
| storeService | GET `/stores/nearby?lat&lng&filters` · GET `/stores/:id` · GET `/stores/:id/products` · GET `/stores/:id/categories` |
| categoryService | GET `/categories` |
| productService | GET `/products/:id?storeId=` |
| searchService | GET `/search?q&lat&lng&type&sort&page` · GET `/search/suggestions` · GET `/search/popular` |
| favouriteService | GET `/favourites` · POST/DELETE `/favourites/stores/:id` · POST/DELETE `/favourites/products/:id` |
| cartService | GET `/cart` · POST `/cart/items` (409 STORE_CONFLICT → confirm → `replace=true`) · PATCH/DELETE `/cart/items/:id` · DELETE `/cart` |
| checkoutService | POST `/checkout/preview` · GET `/checkout/payment-methods` |
| orderService | POST `/orders` (Idempotency-Key) · GET `/orders?status&page` · GET `/orders/:id` · POST `/orders/:id/cancel` · GET `/orders/:id/tracking` · GET `/orders/:id/delivery-otp` |
| paymentService | GET `/payments/:orderId` (gateway hooks later) |
| deliveryService | PATCH `/delivery/status` (online) · GET `/delivery/assignments` · GET `/delivery/assignments/:id` · POST `.../pickup` · POST `.../verify-otp` · POST `/delivery/location` · GET `/delivery/history` |
| notificationService | GET `/notifications` · POST `/notifications/:id/read` · POST `/notifications/push-token` |
| shopkeeperService | POST `/shopkeeper/register` · GET/PATCH `/shopkeeper/store` · products CRUD · inventory + history · GET/PATCH `/shopkeeper/orders` · GET `/shopkeeper/earnings` |
| adminService | dashboard, customers, stores (approve/reject/activate), orders, delivery, products/categories, commissions, settings |
| reportService | GET `/admin/reports/:type?from&to` |
| socket events | `order:status`, `order:location`, `assignment:new`, `assignment:update` (rooms: `user:<id>`, `order:<id>`) |

## 6. Environment & builds

`src/config/env.js` reads `expo-constants` `extra` populated by `app.config.js` from `.env` (`EXPO_PUBLIC_*` only for non-secret values): `API_URL`, `SOCKET_URL`, `MAP_STYLE_URL`, `GEOCODER_URL`, `ROUTING_URL`, `GOOGLE_*_CLIENT_ID`, `APP_ENV`, `ENABLE_DEV_MOCKS`.
`eas.json` profiles: `development` (dev client, mocks allowed), `staging`, `production`. `env.js` throws at startup if `APP_ENV=production` and `API_URL` is http/localhost/private-LAN, and forces `ENABLE_DEV_MOCKS=false`; the mock module is imported via `if (__DEV__)` so it is stripped from release bundles.

## 7. Platform notes that affect the architecture
- **MapLibre**: `@maplibre/maplibre-react-native` needs a **development build** (not Expo Go) and has no web support. `components/map/MapView` will therefore have `MapView.native.js` (MapLibre RN) and `MapView.web.js` (`maplibre-gl`) behind one API.
- **Admin on web**: delivered via Expo web (react-native-web) from the same codebase, using the same navigator/theme/services. SecureStore is not available on web → `storageService` uses an in-memory access token + httpOnly refresh cookie on web (needs backend support – **Question Q7**).
- **Google Sign-In**: `expo-auth-session` / `@react-native-google-signin` needs OAuth client IDs (Android, iOS, Web) – you must create them.

## 8. Implementation notes from F1 (small, within the approved structure)
- `src/config/errorCodes.js` holds the normalised error codes so UI helpers can use them without importing a service.
- `src/navigation/selectNavigator.js` holds the pure "which navigator" decision (unit-tested); `RootNavigator` only renders it.
- `src/navigation/placeholder.js` binds unbuilt routes to `screens/shared/PlaceholderScreen`; each phase swaps in the real screen.
- `src/screens/dev/ComponentGalleryScreen.js` + role preview on Landing exist only when `env.enableDevTools` (requires `APP_ENV=development`, `ENABLE_DEV_TOOLS=true` **and** `__DEV__`).
- No `ThemeContext` yet (light theme only; tokens are imported from `src/theme`). Added later only if dark mode is requested.
- `textSecondary` is `#5F685F`, slightly darker than the brand `#727B72`, because `#727B72` measures 4.39:1 on white (below WCAG AA 4.5:1). The brand value is kept as `textMuted` for large text/hints.
- Layer rules are enforced by ESLint (`frontend/eslint.config.js`).

## 9. Implementation notes from F2
- **Dev mock backend** (`src/services/devMocks/`): `apiClient` swaps `fetch` for it only when `env.useDevMocks` (needs `__DEV__`, `APP_ENV=development` and `ENABLE_DEV_MOCKS=true`). Verified: a production export contains none of the mock code. Unknown endpoints return `501 NOT_MOCKED` rather than invented data. OTP codes are printed to the dev console only. Seed test accounts: `src/services/devMocks/seed.js`.
- Contract the frontend expects: `docs/API_CONTRACT_DRAFT.md` (backend should implement it, or we change both sides).
- Pending OTP verification and reset tokens are kept **in AuthContext memory**, not in route params (on web, params become URL query strings).
- `selectNavigator` now also returns `'pending'` (shopkeeper/delivery not yet approved) and holds the splash until its animation ends.
- Google Sign-In: `services/googleAuthService.js` adapter + `hooks/useGoogleSignIn.js`. Inactive until `@react-native-google-signin/google-signin` is added with OAuth client IDs (expo-auth-session's Google provider is deprecated in SDK 58).

## 10. Implementation notes from F3
- **Map**: `components/map/AppMap.native.js` (MapLibre RN v11) and `AppMap.web.js` (maplibre-gl v6) share one API (`initialCenter`, `onCenterChange`, `ref.flyTo`). Without `MAP_STYLE_URL`, in Expo Go, or if tiles fail, `MapUnavailable` is shown and search/GPS still work.
- maplibre-gl v6 is ESM-only and loads its worker from a separate file; `scripts/copy-maplibre-worker.js` (postinstall) copies it to `public/` and `AppMap.web.js` calls `setWorkerUrl`.
- **Geocoding**: `services/geocoder.js` provider adapter (Photon implemented). The app calls the provider directly – it is not a backend endpoint.
- **Dev providers**: OpenFreeMap (tiles) and Photon (search) are free community services with no key, chosen by the user for development. Switch `MAP_STYLE_URL` / `GEOCODER_URL` before launch.
- **Serviceability**: always from `POST /locations/serviceability` or the address's `serviceability` field. The mock applies each store's own service range (capped by the admin maximum; `devMocks/mockGeo.js`) against dev sample stores in Ameerpet, Hyderabad (`devMocks/seedStores.js`).
- Customers without a selected location start on `LocationSetup` (CustomerNavigator `initialRouteName`). Picked coordinates travel through `LocationContext.draftPick` (memory), never route params.

## 11. Implementation notes from F4
- Services: `catalogService` (/home, /categories), `storeService`, `searchService` (+ recent searches in AsyncStorage), `cartService`. Hooks in `hooks/useCatalog.js` key every query by the selected location, so changing location refetches.
- **Cart**: `CartContext` mirrors the backend cart and is loaded on customer login / cleared on logout. `addItem` resolves `{ conflict }` on `CART_STORE_CONFLICT` so screens ask "Replace cart?" *before* sending `replaceCart: true`. `hooks/useCartActions.js` is the single add/+/− implementation (errors → toasts, conflict → dialog). Quantities are store-aware (`quantityOf(productId, storeId)`).
- Delivery/pickup chosen on the store page is sent with the add that creates the cart (`fulfilment`), later changes use `PATCH /cart`.
- Cards with an action button (ProductCard, ProductRow, CollectionCard, address card) keep the tappable info area and the button as **siblings** – nested buttons are invalid on web and confuse screen readers.
- Dev mock catalogue: `devMocks/seedCatalog.js` (8 categories, 28 products, per-store prices/stock) + `mockCatalog.js` (per-store service range, filters, pagination, cart rules); range change requests in `mockServiceRange.js`.
- **Dev artwork**: `frontend/scripts/generate-dev-art.js` draws original vector illustrations (no stock photos, brands or text) and renders them to `frontend/assets/dev-catalog/*.png` (46 files, ~200 KB). `devMocks/devImages.js` turns them into image URLs that the mock returns as `imageUrl` / `logoUrl` / `coverUrl`, the same way a real backend would. They are only referenced from the mock, so release builds don't include them. Regenerate with `npm i --no-save sharp && node scripts/generate-dev-art.js`.
- Bottom tab bar shows every tab's label (active = green + underline).
- **Phone map in Expo Go**: MapLibre's native engine isn't in Expo Go, so `AppMap.native.js` checks `TurboModuleRegistry.get('MLRNMapViewModule')` and, when it's missing (or the native map crashes), renders `WebViewMap` – maplibre-gl 4.7.1 (pinned, from unpkg) inside `react-native-webview`, talking back via `postMessage`. Development/release builds with the native engine use it automatically. The WebView path needs internet (as do the tiles).

## Backend (`supabase/`)

- **One Edge Function, `api`**, serves `/api/v1/*`. `index.ts` is the only Supabase-specific file; `app.js` and the modules beside it are plain JavaScript, so `dev/server.mjs` runs the same code on PGlite (Postgres in Node) for local work and tests.
- **Private schema `app`**, not exposed by the Data API; RLS is on with no policies, so the function is the only way in. Every request checks the session (token hashes in `app.sessions`) and the role.
- **`store_status.is_live`** is the single answer to "may customers see this store?": store active and owner's account active. Suspending a shopkeeper closes the store everywhere at once.
- **Writes run in one transaction**; admin actions are kept in `admin_audit_log`, account changes in `account_status_history`.
- **Not connected yet:** SMS gateway and payment gateway. Until then login codes can't reach a phone and online payment (so store pickup) is unavailable on a live project.

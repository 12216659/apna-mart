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

**AdminNavigator (responsive):** Drawer (permanent sidebar ≥ 1024 px, slide-in < 1024 px): Dashboard · Customers · Stores · Orders · Delivery · Products & Categories · Commissions · Reports · Settings + detail stacks (CustomerDetail, StoreReview, OrderDetail, PartnerDetail).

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

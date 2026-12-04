# APNA MART – API Contract (DRAFT, written by the frontend)

The backend does not exist yet. This file records **exactly what the frontend currently calls and expects**, so the backend can implement it (or we change both sides together). When the backend team produces the real `docs/API_CONTRACT.md`, that file wins and the frontend services are updated to match.

Until then the app talks to a **dev-only mock** (`frontend/src/services/devMocks/`) that implements this draft. The mock only runs when `APP_ENV=development`, `ENABLE_DEV_MOCKS=true` **and** `__DEV__`; release builds cannot enable it.

## Conventions
- Base path: `/api/v1`. JSON in/out. `Accept-Language: en|te|hi` is sent on every request so the backend can localise `message`.
- Success: `{ "data": <payload> }`.
- Error: HTTP status + `{ "error": { "code": "STRING_CODE", "message": "Human readable", "fieldErrors": { "<field>": "message" }, "details": { ... } } }`.
- Auth: `Authorization: Bearer <accessToken>`. Expired/invalid access token → `401`. The client calls `/auth/refresh` once, retries, and logs out if that fails.
- Phone numbers are sent in E.164 (`+919876543210`). The backend returns a masked form for display (`+91 98•••••210`).
- **OTP codes are never returned to the client** (except by the dev mock's console log). The client only says "code sent" when the response has `sent: true`.

## User object
```json
{
  "id": "usr_123",
  "fullName": "Ravi Kumar",
  "username": "ravi_k",
  "phone": "+919876543210",
  "phoneMasked": "+91 98•••••210",
  "phoneVerified": true,
  "email": null,
  "avatarUrl": null,
  "role": "customer | shopkeeper | delivery | admin",
  "approvalStatus": "approved | pending | rejected",   // shopkeeper & delivery; customers/admin always "approved"
  "approvalNote": null                                  // reason when rejected
}
```

## OTP object (returned whenever a code is sent)
```json
{ "verificationId": "ver_abc", "sent": true, "phoneMasked": "+91 98•••••210", "expiresIn": 300, "resendAfter": 30, "attemptsLeft": 5 }
```

## Auth endpoints

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /auth/username-available?username=` | – | `{ available: boolean }` | 400 `VALIDATION_ERROR` |
| `POST /auth/register` | `{ fullName, username, phone, password }` | OTP object (purpose `signup`) | 409 `USERNAME_TAKEN` (fieldErrors.username) · 409 `PHONE_EXISTS` (fieldErrors.phone) · 400 `VALIDATION_ERROR` · 429 `RATE_LIMITED` (`details.retryAfter`) |
| `POST /auth/otp/resend` | `{ verificationId }` | OTP object | 429 `OTP_RESEND_TOO_SOON` (`details.retryAfter`) · 410 `VERIFICATION_EXPIRED` |
| `POST /auth/otp/verify` | `{ verificationId, code }` | signup/login purpose: `{ accessToken, refreshToken, user }` · reset purpose: `{ resetToken }` | 400 `OTP_INVALID` (`details.attemptsLeft`) · 410 `OTP_EXPIRED` · 429 `OTP_ATTEMPTS_EXCEEDED` |
| `POST /auth/login` | `{ identifier, password }` (identifier = username or phone) | `{ accessToken, refreshToken, user }` | 401 `INVALID_CREDENTIALS` · 403 `PHONE_NOT_VERIFIED` (`details` = OTP object, a new code is sent) · 403 `ACCOUNT_SUSPENDED` · 429 `RATE_LIMITED` |
| `POST /auth/google` | `{ idToken }` | `{ accessToken, refreshToken, user, isNewUser }` | 401 `GOOGLE_TOKEN_INVALID` · 409 `PHONE_REQUIRED` (new Google users must add + verify a phone – flow to be agreed) |
| `POST /auth/password/forgot` | `{ phone }` | OTP object (purpose `reset`). Same response whether or not the number is registered (no account enumeration). | 429 `RATE_LIMITED` |
| `POST /auth/password/reset` | `{ resetToken, newPassword }` | `{ ok: true }` (all refresh tokens revoked) | 410 `RESET_TOKEN_EXPIRED` · 400 `VALIDATION_ERROR` |
| `POST /auth/refresh` | `{ refreshToken }` | `{ accessToken, refreshToken }` (rotated) | 401 |
| `POST /auth/logout` | `{ refreshToken }` | `{ ok: true }` | – (client logs out locally regardless) |
| `GET /users/me` | – | User object | 401 |

### Validation rules the UI pre-checks (backend must enforce the same)
- fullName: 2–60 chars.
- username: 3–20 chars, lowercase letters/digits/underscore, starts with a letter.
- phone: Indian mobile, 10 digits starting 6–9 (sent as `+91…`).
- password: 8–64 chars, at least one letter and one digit.

### Web admin note
Web cannot use SecureStore. Requested: on web, `/auth/login` and `/auth/refresh` also set the refresh token as an `HttpOnly; Secure; SameSite=Strict` cookie, and `/auth/refresh` accepts the cookie when the body has no token.

## Addresses & serviceability (F3)

### Address object
```json
{
  "id": "adr_123",
  "type": "home | work | other",
  "house": "Flat 302, Sai Residency",
  "street": "Ameerpet Main Road",
  "area": "Ameerpet",
  "city": "Hyderabad",
  "state": "Telangana",
  "postalCode": "500016",
  "landmark": "Opp. metro station",
  "latitude": 17.4375,
  "longitude": 78.4483,
  "isDefault": true,
  "serviceability": { "serviceable": true, "storeCount": 3, "radiusMetres": 500, "message": null }
}
```
`serviceability` is computed by the backend at read time from **active, approved stores within 500 m** of the address coordinates. The app only displays it.

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /addresses` | – | Address[] (default first) | 401 |
| `POST /addresses` | Address fields without `id`, `isDefault`, `serviceability` | Address (201). The first address becomes default. | 400 `VALIDATION_ERROR` (fieldErrors) · 409 `ADDRESS_LIMIT` (max 10) |
| `PATCH /addresses/:id` | any subset of the fields | Address | 400 · 404 `NOT_FOUND` |
| `DELETE /addresses/:id` | – | `{ ok: true }`. If it was default, another address becomes default. | 404 |
| `POST /addresses/:id/default` | – | `{ ok: true }` | 404 |
| `POST /locations/serviceability` | `{ latitude, longitude }` | `{ serviceable, storeCount, radiusMetres, message }` | 400 |

Validation: `house`, `area`, `city`, `state` required; `postalCode` 6 digits not starting with 0; `type` one of home/work/other; `latitude`/`longitude` required numbers.

Geocoding (place search and reverse geocoding) is **not** a backend endpoint: the app calls the configured geocoding provider directly (`GEOCODER_URL`). The backend must not trust client-sent address text for anything except display; coordinates are what count for the 500 m rule.

## Catalogue, stores, search & cart (F4)

Every store/product query carries the customer's selected point as `lat` & `lng`. **The backend returns only stores within 500 m of that point that are approved, active and open for orders**; it never trusts the client to filter. Prices and stock are **store-specific**.

### Objects
```json
// Category (admin-managed)
{ "id": "cat_veg", "slug": "vegetables-fruits", "name": "Vegetables & Fruits", "imageUrl": null, "isNew": false }

// StoreSummary (lists)
{ "id": "st_1", "name": "Sri Lakshmi Kirana", "logoUrl": null, "category": "Grocery",
  "distanceMetres": 120, "isOpen": true, "rating": null, "ratingCount": null,
  "deliveryAvailable": true, "pickupAvailable": true, "deliveryEstimate": null, "tags": [] }

// Store (details) = StoreSummary + 
{ "coverUrl": null, "address": "…", "hours": [{ "day": "mon", "open": "07:00", "close": "22:00" }],
  "hoursLabel": "7:00 AM – 10:00 PM", "minOrderAmount": 100, "serviceRadiusMetres": 500,
  "delivery": { "available": true, "fee": 20, "feeLabel": "₹20 delivery fee", "description": "Delivered by the store" },
  "pickup": { "available": true, "fee": 0, "instructions": "Collect at the billing counter" },
  "categories": [{ "id": "cat_veg", "name": "Vegetables & Fruits" }] }

// StoreProduct (store-specific price + stock)
{ "id": "sp_1", "productId": "p_tomato", "storeId": "st_1", "storeName": "…", "name": "Tomato", "brand": null,
  "unitLabel": "1 kg", "description": "…", "imageUrl": null, "images": [], "categoryId": "cat_veg",
  "price": 32, "mrp": 40, "stockStatus": "in_stock | low_stock | out_of_stock", "availableQuantity": 18, "maxPerOrder": 10 }

// Banner (admin-managed promotions)
{ "id": "bn_1", "title": "Fresh vegetables", "subtitle": "From stores near you", "imageUrl": "https://… (illustration shown beside the title)", "tone": "green | orange", "target": { "type": "category", "id": "cat_veg" } }
```
Pagination: `?page=1&pageSize=20` → `{ "items": [...], "page": 1, "pageSize": 20, "total": 57, "hasMore": true }`.

| Method & path | Query | Success `data` |
|---|---|---|
| `GET /home` | `lat,lng` | `{ banners: Banner[], categories: Category[], nearbyStores: StoreSummary[] (≤10), popularProducts: StoreProduct[] (≤10), topDeals: StoreProduct[] (≤5), radiusMetres: 500 }` – `topDeals`: in-stock products at open in-range stores with the biggest discount (`mrp` vs `price`) that was live at any point in the **last 5 days**, biggest first, one entry per product. The window and ranking are server-side; the app shows them as-is in the Home hero carousel. (Dev mock keeps no price history, so it ranks current prices.) |
| `GET /categories` | – | Category[] |
| `GET /stores/nearby` | `lat,lng,categoryId?,openNow?,delivery?,pickup?,sort=distance,page,pageSize` | Page<StoreSummary> |
| `GET /stores/:id` | `lat,lng` | Store. 404 `STORE_NOT_FOUND`; 403 `STORE_OUT_OF_RANGE` if the store is not within 500 m of `lat,lng` |
| `GET /stores/:id/products` | `lat,lng,categoryId?,q?,inStock?,page,pageSize` | Page<StoreProduct> (same 500 m check) |
| `GET /stores/:id/products/:productId` | `lat,lng` | StoreProduct (same 500 m check). 404 `NOT_FOUND` |
| `GET /search` | `q,lat,lng,type=stores|products,inStock?,sort=relevance|distance|price_asc|price_desc,page,pageSize` | Page<StoreSummary> or Page<StoreProduct> |
| `GET /search/popular` | `lat,lng` | `string[]` (popular search terms) |

### Cart (one cart = one store)
```json
{ "id": "cart_1", "store": { "id": "st_1", "name": "…" }, "fulfilment": "delivery | pickup",
  "items": [{ "productId": "p_tomato", "storeProductId": "sp_1", "name": "Tomato", "unitLabel": "1 kg", "imageUrl": null,
              "price": 32, "quantity": 2, "lineTotal": 64, "availableQuantity": 18, "stockStatus": "in_stock" }],
  "itemCount": 2, "subtotal": 64 }
```
An empty cart is `{ "items": [], "itemCount": 0, "subtotal": 0, "store": null }`. Totals are computed by the backend only.

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /cart` | – | Cart | 401 |
| `POST /cart/items?lat&lng` | `{ storeId, productId, quantity, replaceCart?, fulfilment? }` (`quantity` is added to any existing line; `fulfilment` is used when this call creates the cart) | Cart | 409 `CART_STORE_CONFLICT` (`details.currentStore {id,name}`) when the cart holds another store's items and `replaceCart` is not true · 409 `OUT_OF_STOCK` / `QUANTITY_UNAVAILABLE` (`details.availableQuantity`) · 403 `STORE_OUT_OF_RANGE` · 409 `STORE_CLOSED` |
| `PATCH /cart/items/:productId` | `{ quantity }` (0 removes) | Cart | 409 `QUANTITY_UNAVAILABLE` |
| `PATCH /cart` | `{ fulfilment }` | Cart | 400 if the store doesn't offer it |
| `DELETE /cart` | – | empty Cart | – |

## Product details, filters & favourites (F5)

### Product details
Uses `GET /stores/:id/products/:productId?lat&lng` (above). The screen also calls `GET /stores/:id` (open status, name) and `GET /stores/:id/products?categoryId=…` for "More from this store". The discount label ("12% off") is display-only, derived from the backend's `price` and `mrp`.

### Store product filters
`GET /stores/:id/products` gains `sort=relevance|price_asc|price_desc` (default `relevance`). In-stock items always come before out-of-stock ones; within each group, items are ordered by price when a price sort is chosen. `inStock=true` (existing) hides out-of-stock items.

### Favourites (customer only, auth required)
A **store favourite** is keyed by store id. A **product favourite** is keyed by the **store product id** (`sp_…`), because price and stock are store-specific: saving "Tomato at Sri Lakshmi Kirana" is not the same as saving "Tomato" everywhere.

```json
// GET /favourites?lat&lng  →  data
{ "stores":   [ StoreSummary + { "inRange": true, "favouritedAt": "ISO-8601" } ],
  "products": [ StoreProduct + { "storeIsOpen": true, "distanceMetres": 140, "inRange": true, "favouritedAt": "ISO-8601" } ] }
```
- Newest first. Saved items are **always returned**, even when out of range; `inRange` (`false` = more than 500 m from `lat,lng`, `null` when no point is sent) lets the app show "Not available at your current location" instead of hiding them. Out-of-range items can't be added to the cart (the cart endpoint enforces this anyway).
- Items whose store or product was removed by the backend are dropped from the response.

| Method & path | Success `data` | Errors |
|---|---|---|
| `GET /favourites?lat&lng` | as above | 401 |
| `POST /favourites/stores/:storeId` | `{ id, kind: "stores", favourited: true }` (idempotent) | 404 `NOT_FOUND` · 409 `FAVOURITES_LIMIT` (100 per kind) |
| `DELETE /favourites/stores/:storeId` | `{ id, kind: "stores", favourited: false }` (idempotent) | 404 |
| `POST /favourites/products/:storeProductId` | `{ id, kind: "products", favourited: true }` | 404 · 409 `FAVOURITES_LIMIT` |
| `DELETE /favourites/products/:storeProductId` | `{ id, kind: "products", favourited: false }` | 404 |

## Cart, checkout & orders (F6)

All endpoints require a customer session. The backend computes every amount; the app only displays them.

### Checkout preview
`POST /checkout/preview` — body `{ fulfilment?: "delivery" | "pickup", addressId? }`. Reads the server cart; nothing is saved. Used by both the Cart and Checkout screens. 409 `CART_EMPTY` when the cart is empty.
```json
{ "cartId": "cart_1",
  "store": { "id": "st_1", "name": "…", "isOpen": true, "address": "…", "minOrderAmount": 100 },
  "fulfilment": "delivery",
  "fulfilmentOptions": { "delivery": { "available": true, "feeLabel": "₹20 delivery fee", "description": "…" },
                         "pickup":   { "available": true, "instructions": "…" } },
  "items": [ CartItem + { "issue": null | "OUT_OF_STOCK" | "QUANTITY_UNAVAILABLE" } ],
  "itemCount": 3,
  "addresses": [ Address + { "distanceMetres": 140, "eligible": true, "reason": null } ],   // every saved address, checked against THIS store (500 m)
  "address": Address | null,            // the requested addressId (delivery only)
  "pickup": { "storeAddress": "…", "instructions": "…" } | null,
  "paymentMethods": [{ "id": "cod", "label": "Cash on Delivery", "description": "…", "available": true }],
  "priceLines": [{ "key": "subtotal", "amount": 120 }, { "key": "deliveryFee", "amount": 20, "label": null }],
  "total": 140,
  "couponsSupported": false,
  "canPlace": false,
  "blockers": [{ "code": "STORE_CLOSED | ITEM_UNAVAILABLE | BELOW_MINIMUM | ADDRESS_REQUIRED | ADDRESS_OUT_OF_RANGE", "message": "…", "details": {} }] }
```
If the requested `fulfilment` isn't offered, the cart's own fulfilment is used (`fulfilment` in the response says which). Coupons are not supported yet (`couponsSupported: false`); the app hides the coupon field until the backend supports them.

`GET /checkout/payment-methods` → `[{ id, label, description, available }]`. Only `cod` for now.

### Place order (idempotent)
`POST /orders` with header **`Idempotency-Key: <uuid>`** (required, 400 `IDEMPOTENCY_KEY_REQUIRED` without it).
Body `{ fulfilment, addressId (delivery), paymentMethod: "cod", instructions? (≤ 200 chars), expectedTotal }`.
- Success: **201** `Order`, and the cart is emptied. Stock is decremented at this moment, after re-checking it.
- **Same key + same body again** (e.g. a retry after a timeout): **200** with the *same* order and `meta.replayed: true` — never a second order. Keys are scoped to the user and kept for at least 24 h.
- Same key + different body: 422 `IDEMPOTENCY_KEY_REUSED`.
- `expectedTotal` ≠ current total: 409 `PRICE_CHANGED` (`details.total`) — the app re-fetches the preview and asks the shopper to review.
- Any preview blocker: 409 with that blocker's `code` (`details.blockers` lists all). 409 `CART_EMPTY`. 400 `VALIDATION_ERROR` (`fieldErrors`).

The app creates one key per checkout attempt and **reuses it for every retry of that attempt**; it makes a new key only when the shopper changes something that affects the order (fulfilment, address, payment, instructions, total).

```json
// Order
{ "id": "ord_1", "orderNumber": "AM1001", "status": "placed", "statusHistory": [{ "status": "placed", "at": "ISO-8601" }],
  "fulfilment": "delivery", "store": { "id": "st_1", "name": "…", "address": "…" },
  "items": [{ "productId": "p_tomato", "storeProductId": "sp_1", "name": "Tomato", "unitLabel": "1 kg", "imageUrl": null, "price": 32, "quantity": 2, "lineTotal": 64 }],
  "itemCount": 2, "priceLines": [...], "total": 84,
  "payment": { "method": "cod", "status": "pending", "label": "Cash on Delivery", "amountDue": 84 },
  "address": Address | null, "pickup": { "storeAddress": "…", "instructions": "…" } | null,
  "instructions": "Ring the bell" | null, "placedAt": "ISO-8601", "canCancel": true }

// OrderSummary (lists)
{ "id", "orderNumber", "storeName", "placedAt", "itemCount", "total", "status", "fulfilment", "paymentStatusLabel" }
```

| Method & path | Query | Success `data` |
|---|---|---|
| `GET /orders` | `status=active|completed|cancelled` (omit = all), `page`, `pageSize` | Page<OrderSummary>, newest first |
| `GET /orders/:id` | – | Order. 404 `NOT_FOUND` (also for another user's order) |

Status groups: active = placed, confirmed, preparing, ready, ready_for_pickup, assigned, picked_up, out_for_delivery · completed = delivered, collected · cancelled = cancelled, rejected. Cancel, tracking and delivery OTP come in F9.

## Shopkeeper (F7)

Every `/shopkeeper/*` endpoint except `register` needs a session whose user has `role: "shopkeeper"` **and** `approvalStatus: "approved"`, and acts only on **that user's own store** (`user.storeId`). Errors: 401 · 403 `FORBIDDEN` (other role) · 403 `NOT_APPROVED` · 409 `STORE_NOT_READY` (approved but no store linked). Changes are visible to customers immediately through the existing catalogue endpoints (prices, stock, active flag, open/closed, hours, minimum order, delivery/pickup settings).

### Registration
`POST /shopkeeper/register` (no auth) — `{ fullName, username, phone, password, store: { name, category, address, latitude, longitude } }` where `category` is one of `grocery | supermarket | general | fruits_veg | dairy | bakery | meat_fish | pharmacy` → 201 OTP object (same as `/auth/register`, purpose `signup`). Creates a user with `role: "shopkeeper"`, `approvalStatus: "pending"` and a store application for admin review (F10). Field errors use the same keys as signup plus `storeName`, `storeCategory`, `storeAddress`, `storeLocation`. 409 `USERNAME_TAKEN` / `PHONE_EXISTS`. After OTP verify the session opens on the Pending approval screen. Store photo / documents upload is not part of the draft yet (needs an upload endpoint).

### Dashboard
`GET /shopkeeper/dashboard` → `{ store: { id, name, isOpen, category, hoursLabel }, today: { orders, revenue, completed }, newOrders, activeOrders, recentNew: ShopOrderSummary[] (≤5), lowStockCount, lowStock: ShopProduct[] (≤8) }`. "Today" = orders placed today (store time zone); revenue excludes cancelled/rejected orders.

### Store settings
`GET /shopkeeper/store` → `{ id, name, category, address, latitude, longitude, phone, isOpen, hours: [{ day: "mon".."sun", open: "HH:MM", close: "HH:MM", closed }] (always 7, Mon first), hoursLabel, minOrderAmount, serviceRadiusMetres, delivery: { available, fee, feeLabel, description }, pickup: { available, instructions } }`.
`PATCH /shopkeeper/store` — any of `name` (2–60), `phone`, `isOpen`, `minOrderAmount` (0–5000, integer ₹), `hours` (all 7 days; open < close), `delivery: { available, fee (0–200), description (≤120) }`, `pickup: { available, instructions (≤200) }`. At least one of delivery/pickup must stay available. Address and map location are **not** editable here (moving a store needs admin re-approval because of the 500 m rule). 400 `VALIDATION_ERROR` with `fieldErrors` (`name`, `phone`, `minOrderAmount`, `hours`, `deliveryFee`, `deliveryDescription`, `pickupInstructions`, `pickup`).

### Products & inventory
```json
// ShopProduct = StoreProduct + 
{ "isActive": true, "lowStockThreshold": 5, "isLowStock": false, "isCustom": false }
```
Catalogue products (`isCustom: false`) come from Apna Mart's master catalogue: the shop sets only `price`, `mrp`, `isActive`, `lowStockThreshold`. Shop-created products (`isCustom: true`) can also edit `name`, `brand`, `unitLabel`, `categoryId`, `description`. Inactive products are hidden from customers (and dropped from their favourites); an inactive item already in a cart is reported as unavailable at checkout.

| Method & path | Body / query | Success `data` | Errors |
|---|---|---|---|
| `GET /shopkeeper/products` | `q, categoryId, status=active|inactive, lowStock=true, page, pageSize` | Page<ShopProduct> (active first, A–Z) | – |
| `GET /shopkeeper/products/:storeProductId` | – | ShopProduct + `description` | 404 |
| `POST /shopkeeper/products` | `{ name, brand?, unitLabel, categoryId, price, mrp?, description?, stock, lowStockThreshold?, isActive? }` | 201 ShopProduct | 400 `VALIDATION_ERROR` (`name, unitLabel, categoryId, price, mrp, stock, description`) |
| `PATCH /shopkeeper/products/:storeProductId` | partial, see above; `mrp ≥ price` | ShopProduct | 400 (details of catalogue products → `fieldErrors.name`) · 404 |
| `POST /shopkeeper/products/:storeProductId/stock` | `{ change: ±int (≠0, |n| ≤ 10000), reason: restock|damaged|correction|returned|sold_offline, note? (≤120) }` | ShopProduct | 400 · **409 `STOCK_NEGATIVE`** (`details.available`) — stock never goes below 0 |
| `GET /shopkeeper/products/:storeProductId/stock-history` | `page, pageSize` | Page<`{ id, at, change, reason, note, orderNumber, balance }`>, newest first | 404 |

History reasons also include `initial` (opening stock), `order` (−qty when a customer order is placed) and `order_cancelled` (+qty when the shop rejects an order).

### Orders
`GET /shopkeeper/orders?status=new|active|completed|cancelled&page&pageSize` → Page<ShopOrderSummary `{ id, orderNumber, customerName, placedAt, itemCount, total, status, fulfilment, paymentStatusLabel, pickupVerified }`>, newest first. Groups: new = placed · active = confirmed … out_for_delivery · completed = delivered, collected · cancelled = cancelled, rejected.
`GET /shopkeeper/orders/:id` → Order + `{ customer: { name, phoneMasked }, pickupOtp, allowedActions: string[] }`. `pickupOtp` is `null` for delivery orders; for store-pickup orders it is the OTP's **state only** – `{ required, verified, verifiedAt, verifiedByName, attemptsLeft, expired, locked }` – never the code, hash or salt.
`POST /shopkeeper/orders/:id/actions` `{ action, reason? }` → updated order (same shape). The app shows **only** the actions in `allowedActions`:

| From status | Actions → new status |
|---|---|
| placed | `accept` → confirmed · `reject` (reason 3–200 chars) → rejected |
| confirmed | `start_preparing` → preparing · `reject` → rejected |
| preparing | `mark_ready` → `ready` (delivery, waits for a delivery partner – F8) or `ready_for_pickup` (pickup) |
| ready_for_pickup | none until the customer's pickup OTP is verified (below); then `mark_collected` → collected (COD marked paid, `completedAt` set) |

`mark_collected` without a verified pickup OTP → 409 `PICKUP_OTP_REQUIRED` (even if a client skips `allowedActions`).

`POST /shopkeeper/orders/:id/pickup-otp/verify` `{ otp }` → updated order (same shape, `pickupOtp.verified: true`, `allowedActions: ["mark_collected"]`; status stays `ready_for_pickup`, shown as "Pickup verified" on both panels). Only the shop that owns the order (others 404; non-shopkeepers 403), only for pickup orders in `ready_for_pickup`. On success the OTP is marked used and the order gets `pickupVerifiedAt` + `pickupVerifiedBy` (customer responses omit `pickupVerifiedBy`); the customer is notified (`order_pickup_verified`). On any failure the order is unchanged. Errors: 400 `OTP_INVALID` ("Incorrect pickup OTP. Please try again.", `details.attemptsLeft`) · 410 `OTP_EXPIRED` (no attempt used) · 429 `OTP_ATTEMPTS_EXCEEDED` · 409 `OTP_ALREADY_USED` (repeat) · 409 `NOT_READY` · 409 `NOT_PICKUP_ORDER` (delivery order – the partner verifies its delivery OTP).

**Store pickup OTP (backend rules):** same generation, hashing, encryption-at-rest, expiry, attempt-limit, single-use and regeneration rules as the delivery OTP below, but a **separate record** – never shared with or derived from the delivery OTP:
- Created when a **pickup** order is placed (`POST /orders`); delivery orders never get one (and pickup orders never get a delivery OTP).
- Returned only by the customer's `GET /orders/:id/pickup-otp`; never by shop, partner or admin endpoints.
- Verify and record in **one transaction** with a conditional update (`… WHERE id = :id AND status = 'ready_for_pickup' AND pickup_otp_verified_at IS NULL`), and `mark_collected` with `… AND pickup_otp_verified_at IS NOT NULL`, so two submissions can't both succeed.
- Suggested table `pickup_otps` (or columns on `orders`): `order_id`, `pickup_otp_hash`, `pickup_otp_salt`, `pickup_otp_sealed`, `pickup_otp_expires_at`, `pickup_otp_attempts`, `pickup_otp_verified_at`, `pickup_otp_verified_by` (shopkeeper user id), `pickup_otp_regenerations`; plus `orders.pickup_verified_at`, `orders.pickup_verified_by`.

Rejecting restores the stock and shows `rejectReason` to the customer. 409 `INVALID_TRANSITION` (`details.status`, `details.allowedActions`) when the order changed meanwhile.

### Earnings
`GET /shopkeeper/earnings?from=YYYY-MM-DD&to=YYYY-MM-DD` (default: last 7 days) → `{ from, to, commissionRate, orders, gross, commission, net, days: [{ date, orders, gross, commission, net }] }` for **completed** orders by completion date. `commission = round(total × commissionRate)`; the rate is set by admin (F10) — the dev mock uses a sample 5 %.

## Delivery partner (F8)

Every `/delivery/*` endpoint except `register` needs `role: "delivery"` **and** `approvalStatus: "approved"` (401 · 403 `FORBIDDEN` · 403 `NOT_APPROVED`).

### Registration
`POST /delivery/register` (no auth) — `{ fullName, username, phone, password, vehicle: { type: bicycle|ebike|scooter|motorcycle, number? } }` → 201 OTP object (purpose `signup`). `number` (Indian registration format, e.g. `TS09AB1234`) is required for scooter/motorcycle. Creates `role: "delivery"`, `approvalStatus: "pending"` + an application for admin review (F10). Field errors: signup keys + `vehicleType`, `vehicleNumber`. Photo / ID documents need an upload endpoint (not in the draft yet).

### Status & location
| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /delivery/me` | – | `{ online, vehicle: { type, number }, lastLocationAt, payPerDelivery }` | – |
| `PATCH /delivery/status` | `{ online }` | `{ online }` (going offline also forgets the last location) | 409 `HAS_ACTIVE_DELIVERY` (can't go offline mid-delivery) |
| `POST /delivery/location` | `{ latitude, longitude, accuracy? }` | `{ received: true }` | 409 `OFFLINE` · 400 |

The app sends location **only while online**, in the foreground, every ~15 s / 25 m (after explaining why and asking permission). Background tracking needs a development build (F13). During an active delivery the backend uses these fixes for customer tracking (F9).

### Dashboard & offers
`GET /delivery/dashboard` → `{ online, hasLocation, today: { deliveries, earnings, cashCollected }, active: Assignment | null }`.
`GET /delivery/offers` → `{ items: Offer[], reason: null | "OFFLINE" | "NO_LOCATION" }`. Offers are **ready** delivery orders with no partner, whose store is within **3 km** of the partner's last location (≤ 10 min old), nearest first, excluding ones this partner declined.
```json
// Offer — the customer's exact address is shown only after accepting
{ "orderId": "ord_1", "orderNumber": "AM1001", "store": { "name": "…", "address": "…", "distanceFromYouMetres": 420 },
  "dropArea": "Ameerpet, Hyderabad", "tripDistanceMetres": 260, "itemCount": 3, "cashToCollect": 210, "earning": 25, "readyAt": "ISO-8601" }
```
`POST /delivery/offers/:orderId/accept` → Assignment; order becomes `assigned`. 409 `OFFER_TAKEN` (someone else was first / no longer ready) · 409 `HAS_ACTIVE_DELIVERY` (one at a time) · 409 `OFFLINE`.
`POST /delivery/offers/:orderId/decline` → `{ declined: true }` (hidden for this partner).

### Active delivery
```json
// Assignment
{ "orderId", "orderNumber", "status", "step": "to_store | to_customer | delivered | closed",
  "store": { "name", "address", "latitude", "longitude" },
  "customer": { "name", "phoneMasked", "address": Address, "latitude", "longitude", "instructions" },
  "items": [{ "name", "unitLabel", "quantity" }], "itemCount", "cashToCollect", "paymentLabel", "earning",
  "assignedAt", "pickedUpAt", "deliveredAt", "otpAttemptsLeft", "allowedActions": ["pickup","release"] | ["deliver"] | [] }
```
| Method & path | Body | Result | Errors |
|---|---|---|---|
| `GET /delivery/assignments/current` | – | Assignment or `null` | – |
| `GET /delivery/assignments/:orderId` | – | Assignment (own deliveries only) | 404 |
| `POST /delivery/assignments/:orderId/pickup` | – | **Collect order.** Only the assigned partner, only once, only after the store marked it `ready`. Records `pickedUpAt`; order → `picked_up` → `out_for_delivery` (shop sees "Collected", customer "Order collected"); the shop owner is notified (`order_collected_by_partner`) | 409 `INVALID_TRANSITION` (repeat / wrong step) · 409 `NOT_READY` · 404 (not your delivery) |
| `POST /delivery/assignments/:orderId/release` | `{ reason }` (before pickup only) | `{ released: true }`; order back to `ready` for other partners | 400 · 409 |
| `POST /delivery/assignments/:orderId/deliver` | `{ otp }` | **Verify OTP & complete.** Only the assigned partner, only after collection. On success: OTP marked used (`verifiedAt`, `verifiedBy`), order → `delivered`, `delivery.otpVerifiedAt` + `deliveredBy` recorded, COD marked paid, `cashCollected` + `earning` recorded. On any failure nothing about the order changes | 400 `OTP_INVALID` ("Incorrect OTP. Please try again.", `details.attemptsLeft`) · 410 `OTP_EXPIRED` (no attempt used) · 429 `OTP_ATTEMPTS_EXCEEDED` (after 5 wrong codes → support) · 409 `OTP_ALREADY_USED` / `INVALID_TRANSITION` (repeat) · 404 (not your delivery) |

**Delivery OTP (backend rules):**
- Created by the backend **when a delivery order is placed** (`POST /orders`), one per order, 4 digits from a CSPRNG with no modulo bias. Never hard-coded, never logged in production.
- Stored as `otp_hash = SHA-256(salt + ":" + otp)` with a random 16-byte `otp_salt`. Verification compares hashes in constant time. The customer-visible copy is kept **encrypted at rest** (AES-256-GCM, KMS key) and decrypted only for `GET /orders/:id/delivery-otp`.
- `otp_expires_at` = created + `DELIVERY_OTP_TTL` (config, default 6 h). `otp_attempts` counts wrong tries; `DELIVERY_OTP_MAX_ATTEMPTS` (default 5) locks it. `otp_verified_at` + `otp_verified_by` mark it used; a used OTP can't be verified again.
- Returned **only** by the customer's own `GET /orders/:id/delivery-otp`. Never by partner, shop or admin endpoints (partners see `otpAttemptsLeft` only). Only the partner assigned to the order can verify it (others get 404).
- Releasing a delivery keeps the OTP (it belongs to the order). Admin cancel withdraws it.
- Suggested columns on `orders` / a `delivery_otps` table: `otp_hash`, `otp_salt`, `otp_sealed`, `otp_expires_at`, `otp_attempts`, `otp_verified_at`, `otp_verified_by`, `otp_regenerations`, plus `collected_at` (= `delivery.pickedUpAt`) and `delivered_at`.

Orders returned to customers and shops expose only `delivery: { partnerName, assignedAt, pickedUpAt, deliveredAt }`.

### History
`GET /delivery/history?page&pageSize` → Page<`{ orderId, orderNumber, storeName, dropArea, deliveredAt, earning, cashCollected }`> (newest first) + `summary: { today, week }` each `{ deliveries, earnings, cashCollected }`. Payout per delivery is set by admin (F10); the dev mock uses a sample ₹25.

## Order details, tracking & delivery code (F9)

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /orders/:id/tracking` | – | Tracking (below) | 404 |
| `GET /orders/:id/delivery-otp` | – | `{ code, length, expiresAt, expired, attemptsLeft, locked, canRegenerate }`. `code` is `null` once expired, locked or used. Available for delivery orders from `placed` until delivered | 409 `OTP_NOT_AVAILABLE` (pickup order / finished) · 404 |
| `POST /orders/:id/delivery-otp/regenerate` | – | Same shape with a new code; resets wrong attempts. Rate-limited: 60 s after the last OTP, at most 3 per order | 429 `OTP_REGEN_TOO_SOON` (`details.retryAfterSeconds`) · 429 `OTP_REGEN_LIMIT` · 409 `OTP_NOT_AVAILABLE` |
| `GET /orders/:id/pickup-otp` | – | **STORE PICKUP OTP**, customer only: `{ code, length, expiresAt, expired, attemptsLeft, locked, canRegenerate, verified, verifiedAt }`. Shown from `placed` until the shop verifies it; after that `{ code: null, verified: true }` | 409 `NOT_PICKUP_ORDER` · 409 `OTP_NOT_AVAILABLE` · 404 |
| `POST /orders/:id/pickup-otp/regenerate` | – | Same shape with a new code; same rate limits as the delivery OTP | 429 `OTP_REGEN_TOO_SOON` · 429 `OTP_REGEN_LIMIT` · 409 `NOT_PICKUP_ORDER` / `OTP_NOT_AVAILABLE` |
| `POST /orders/:id/cancel` | `{ reason }` (3–200) | Order (`status: "cancelled"`, `cancelReason`) — stock is restored | 409 `CANNOT_CANCEL` (only while `placed`, i.e. before the store accepts) · 400 |

```json
// Tracking
{ "orderId", "orderNumber", "status", "fulfilment", "statusHistory": [{ "status", "at" }],
  "store": { "name", "address", "latitude", "longitude" },
  "destination": { "latitude", "longitude", "label" } | null,          // delivery only
  "partner": { "name", "vehicleType", "online",
               "location": { "latitude", "longitude", "at" } | null,  // only while assigned / picked up / out for delivery
               "locationStale": true | false | null } | null,           // last fix older than 2 min
  "etaMinutes": null,                                                   // null until a routing provider exists – never invented
  "pollAfterSeconds": 10, "updatedAt": "ISO-8601" }
```
**Live updates:** the app polls `/tracking` every `pollAfterSeconds` (10 s during an active delivery) while the screen is open and the app is in the foreground. When `SOCKET_URL` is configured the backend should push the same Tracking shape as `order:status` / `order:location` on room `order:<id>`; polling stays as the fallback. Banners: device offline, partner offline, partner location stale.

**Delivery code:** shown to the customer from `assigned` until delivered, together with how many tries the partner has left. It is the same 4-digit code the partner must enter (F8); it never appears in partner or shop responses.

Order objects also carry `cancelReason` (customer cancelled) and `rejectReason` (store rejected) when set.

## Admin (F10)

Every `/admin/*` endpoint needs `role: "admin"` (401 · 403 `FORBIDDEN`). Admin uses the normal login; on web the session should come from an httpOnly refresh cookie (open question Q7).

| Method & path | Body / query | Success `data` |
|---|---|---|
| `GET /admin/dashboard` | – | `{ queue: Application[] (pending, ≤10, newest first), pending: { stores, partners }, pipeline: [{ key: placed|accepted|ready|withPartner, count }], today: { orders, gmv, commission, completed }, counts: { customers, activeStores, partners, partnersOnline } }` |
| `GET /admin/applications` | `type=store|partner, status=pending|approved|rejected, page, pageSize` | Page<Application> |
| `POST /admin/applications/:id/approve` | – | Application. A **store** approval creates the store (closed, pickup only, 9–9 hours) linked to the owner; the shop finishes setup in Store settings. 409 `ALREADY_DECIDED` |
| `POST /admin/applications/:id/reject` | `{ reason }` (3–300; shown to the applicant on Pending approval) | Application. 400 · 409 |
| `GET /admin/stores` | `q, status=active|inactive, page` | Page<`{ id, name, category, address, isActive, isOpen, owner: { id, name, phoneMasked, suspended } | null, orders, gmv, products }`> |
| `GET /admin/stores/:id` | – | store row + `latitude, longitude, hoursLabel, deactivateReason, recentOrders` |
| `POST /admin/stores/:id/status` | `{ active, reason? }` (reason required to deactivate) | store row. **Inactive stores are hidden from customers** (lists, search, store/product pages, cart) |
| `GET /admin/customers` · `GET /admin/partners` | `q, status=active|suspended|pending, page` | Page<`{ id, name, username, phoneMasked, role, approvalStatus, suspended, suspendReason, orders, spent, vehicle, online, deliveries }`> |
| `GET /admin/users/:id` | – | person row + `recentOrders` |
| `POST /admin/users/:id/suspend` | `{ suspended, reason? }` (reason required to suspend) | person row. Suspending **signs the user out everywhere** (sessions revoked) and takes partners offline; login returns 403 `ACCOUNT_SUSPENDED`. Admins can't be suspended here. |
| `GET /admin/orders` | `status=active|completed|cancelled, q (order no. / customer / store), storeId, page` | Page<`{ id, orderNumber, status, fulfilment, placedAt, total, itemCount, storeId, storeName, customerName, partnerName }`> |
| `GET /admin/orders/:id` | – | Order + `customer: { id, name, phoneMasked }`, `canAdminCancel` |
| `POST /admin/orders/:id/cancel` | `{ reason }` | Order (`cancelledBy: "admin"`); stock restored; delivery code withdrawn. 409 `CANNOT_CANCEL` once picked up / delivered / closed |
| `GET /admin/settings` · `PATCH /admin/settings` | `{ commissionRate (0–0.3), partnerPay (₹0–200 per delivery), codEnabled }` | settings + `serviceRadiusMetres: 500` (fixed rule, display only) |
| `GET /admin/reports` | `from, to` (YYYY-MM-DD, default last 7 days) | `{ from, to, orders, completed, cancelled, gmv, commission, partnerPayouts, commissionRate, byStore: [{ storeId, name, orders, gmv, commission }], byDay: [{ date, orders, gmv }] }` |

```json
// Application
{ "id", "type": "store | partner", "status": "pending | approved | rejected", "submittedAt", "decidedAt", "reason",
  "applicant": { "id", "name", "username", "phoneMasked" },
  "store": { "name", "category", "categoryLabel", "address", "latitude", "longitude" },   // type store
  "vehicle": { "type", "number" } }                                                      // type partner
```
`commissionRate` and `partnerPay` drive shop earnings (F7) and partner pay (F8) everywhere. `codEnabled: false` makes Cash on Delivery unavailable at checkout (the only payment method today). Catalogue management (categories, product moderation) is planned as F10b.

## Catalogue management (F10b, admin only)

| Method & path | Body / query | Success `data` |
|---|---|---|
| `GET /admin/categories` | – | `[{ id, name, slug, isActive, isNew, sortOrder, productCount }]` in display order (hidden ones included) |
| `POST /admin/categories` | `{ name }` (2–40, unique) | 201 category. 409 `DUPLICATE` |
| `PATCH /admin/categories/:id` | `{ name?, isActive?, isNew? }` | full category list |
| `POST /admin/categories/:id/move` | `{ direction: "up" | "down" }` | full category list (new order) |
| `GET /admin/products` | `q, source=catalogue|shop, status=blocked, page` | Page<`{ productId, name, brand, unitLabel, categoryId, categoryName, isCustom, storeName, storesCount, blocked, blockReason }`> |
| `POST /admin/products/:productId/block` | `{ blocked, reason? }` (reason required to block) | `{ productId, blocked, blockReason }` |

- `GET /categories` (customers, shops) returns only **active** categories in admin order. Products in a **hidden category** disappear for customers.
- A **blocked** product is hidden for customers in every store (lists, search, product page, cart add). Shops see it as `isBlocked: true`, inactive; trying to switch it back on returns 409 `PRODUCT_BLOCKED`.
- Category images and moving products between categories need an upload endpoint / product editing – later.

## Notifications (F11, any signed-in role)

| Endpoint | Body / query | Returns |
|---|---|---|
| `GET /notifications` | `page, pageSize (≤50)` | Page<Notification> + `unreadCount` |
| `GET /notifications/unread-count` | – | `{ unreadCount }` |
| `POST /notifications/:id/read` | – | `{ unreadCount }` |
| `POST /notifications/read-all` | – | `{ unreadCount: 0 }` |
| `GET /notifications/preferences` | – | `{ keys: string[], preferences: { [key]: boolean } }` |
| `PATCH /notifications/preferences` | `{ [key]: boolean }` (only this role's keys) | same as GET; unknown key → 400 `VALIDATION_ERROR` |
| `POST /notifications/devices` | `{ token: 'ExponentPushToken[…]', platform }` | `{ registered: true }` (a token moves to the latest user) |
| `DELETE /notifications/devices/:token` | – | `{ removed: true }` (call on logout) |

`Notification = { id, type, title, body, params, data: { orderId?, route? }, read, createdAt }`.
- `title`/`body` are the English text the push message carries; the app shows `type` + `params` in the user's language (`notif.<type>` strings).
- Types: `order_placed, order_accepted, order_rejected, order_ready_pickup, order_collected, partner_assigned, out_for_delivery, order_delivered, order_cancelled_admin` (customer); `new_order, order_cancelled_by_customer` (shop); `delivery_request` (rider); `application_approved, application_rejected` (shop/rider, always sent).
- Preference keys by role: customer `orderUpdates, offers` (offers defaults off), shopkeeper `newOrders`, delivery `deliveryRequests`, admin none.
- Push: the backend sends through the Expo push service to every registered token whose owner's preference allows the type. The app polls `GET /notifications` every 30 s while open and de-duplicates by `id`.

## Later phases
Store, product, cart, order, delivery, shopkeeper and admin endpoints are listed in `ARCHITECTURE.md` §5 and will be detailed here as each phase is built.

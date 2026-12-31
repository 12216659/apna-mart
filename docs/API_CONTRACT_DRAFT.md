# SamiBaz – API Contract (DRAFT, written by the frontend)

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
{ "verificationId": "ver_abc", "sent": true, "phoneMasked": "+91 98•••••210", "expiresIn": 300, "resendAfter": 30, "attemptsLeft": 5, "channel": "whatsapp" }
```

## Auth endpoints

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /auth/username-available?username=` | – | `{ available: boolean }` | 400 `VALIDATION_ERROR` |
| `POST /auth/otp/request` | `{ phone, purpose: "register" \| "phone_login" }` | OTP object. `phone_login` answers the same way whether or not the number has an account | 409 `PHONE_EXISTS` (register only) · 429 `OTP_RESEND_TOO_SOON` (`details.retryAfter`) |
| `POST /auth/register` (customer sign-up) | `{ fullName, username, phone, acceptedTerms: true, verificationId, code }`; the OTP is checked and the account created in one transaction, so a failed sign-up (e.g. username taken) does not use up the code | `{ accessToken, refreshToken, user }` | `otp/verify` errors · 409 `USERNAME_TAKEN` · 409 `PHONE_EXISTS` · 400 `VALIDATION_ERROR` |
| `POST /auth/register` (older form, with a password) | `{ fullName, username, phone, password }` | OTP object (purpose `signup`) | 409 `USERNAME_TAKEN` (fieldErrors.username) · 409 `PHONE_EXISTS` (fieldErrors.phone) · 400 `VALIDATION_ERROR` · 429 `RATE_LIMITED` (`details.retryAfter`) |
| `POST /auth/otp/resend` | `{ verificationId }` | OTP object | 429 `OTP_RESEND_TOO_SOON` (`details.retryAfter`) · 410 `VERIFICATION_EXPIRED` |
| `POST /auth/otp/verify` | `{ verificationId, code }` | signup/login purpose: `{ accessToken, refreshToken, user }` · reset purpose: `{ resetToken }` · `phone_login`: the same as login | 404 `NO_ACCOUNT` (`phone_login`, only after the right code) · 400 `OTP_INVALID` (`details.attemptsLeft`) · 410 `OTP_EXPIRED` · 429 `OTP_ATTEMPTS_EXCEEDED` |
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
  "serviceability": { "serviceable": true, "storeCount": 3, "message": null }
}
```
`serviceability` is computed by the backend at read time from **active, approved stores whose own service range covers** the address coordinates (§Store service range). The app only displays it.

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /addresses` | – | Address[] (default first) | 401 |
| `POST /addresses` | Address fields without `id`, `isDefault`, `serviceability` | Address (201). The first address becomes default. | 400 `VALIDATION_ERROR` (fieldErrors) · 409 `ADDRESS_LIMIT` (max 10) |
| `PATCH /addresses/:id` | any subset of the fields | Address | 400 · 404 `NOT_FOUND` |
| `DELETE /addresses/:id` | – | `{ ok: true }`. If it was default, another address becomes default. | 404 |
| `POST /addresses/:id/default` | – | `{ ok: true }` | 404 |
| `POST /locations/serviceability` | `{ latitude, longitude }` | `{ serviceable, storeCount, message }` (`message` = "No stores currently serve your selected location. Please try another delivery address." when none) | 400 |

Validation: `house`, `area`, `city`, `state` required; `postalCode` 6 digits not starting with 0; `type` one of home/work/other; `latitude`/`longitude` required numbers.

Geocoding (place search and reverse geocoding) is **not** a backend endpoint: the app calls the configured geocoding provider directly (`GEOCODER_URL`). The backend must not trust client-sent address text for anything except display; coordinates are what count for the service-range rule.

## Catalogue, stores, search & cart (F4)

Every store/product query carries the customer's selected point as `lat` & `lng`. **The backend returns only approved, active stores whose own service range (capped by the platform maximum) covers that point**; it never trusts the client to filter. Prices and stock are **store-specific**.

### Objects
```json
// Category (admin-managed)
{ "id": "cat_veg", "slug": "vegetables-fruits", "name": "Vegetables & Fruits", "imageUrl": null, "isNew": false }

// StoreSummary (lists)
{ "id": "1", "name": "Sri Lakshmi Kirana", "logoUrl": null, "category": "Grocery",
  "distanceMetres": 120, "isOpen": true, "rating": null, "ratingCount": null,
  "deliveryAvailable": true, "pickupAvailable": true, "deliveryEstimate": null, "tags": [] }

// Store (details) = StoreSummary + 
{ "coverUrl": null, "address": "…", "hours": [{ "day": "mon", "open": "07:00", "close": "22:00" }],
  "hoursLabel": "7:00 AM – 10:00 PM", "minOrderAmount": 100, "serviceRadiusMetres": 500,
  "delivery": { "available": true, "fee": 20, "feeLabel": "₹20 delivery fee", "description": "Delivered by the store" },
  "pickup": { "available": true, "fee": 0, "instructions": "Collect at the billing counter" },
  "categories": [{ "id": "cat_veg", "name": "Vegetables & Fruits" }] }

// StoreProduct (store-specific price + stock)
{ "id": "sp_1", "productId": "p_tomato", "storeId": "1", "storeName": "…", "name": "Tomato", "brand": null,
  "unitLabel": "1 kg", "description": "…", "imageUrl": null, "images": [], "categoryId": "cat_veg",
  "price": 32, "mrp": 40, "stockStatus": "in_stock | low_stock | out_of_stock", "availableQuantity": 18, "maxPerOrder": 10 }
```
Pagination: `?page=1&pageSize=20` → `{ "items": [...], "page": 1, "pageSize": 20, "total": 57, "hasMore": true }`.

| Method & path | Query | Success `data` |
|---|---|---|
| `GET /home` | `lat,lng` | `{ categories: Category[], nearbyStores: StoreSummary[] (≤10), popularProducts: StoreProduct[] (≤10), topDeals: StoreProduct[] (≤5), serviceable, message }` (`radiusMetres` removed 2026-12-05: every store has its own range; `message` is the no-store text when `nearbyStores` is empty) – `topDeals`: in-stock products at open in-range stores with the biggest discount (`mrp` vs `price`) that was live at any point in the **last 5 days**, biggest first, one entry per product. The window and ranking are server-side; the app shows them as-is in the Home hero carousel. (Dev mock keeps no price history, so it ranks current prices.) |
| `GET /categories` | – | Category[] |
| `GET /stores/nearby` | `lat,lng,categoryId?,openNow?,delivery?,pickup?,sort=distance,page,pageSize` | Page<StoreSummary> |
| `GET /stores/:id` | `lat,lng` | Store. 404 `STORE_NOT_FOUND`; 403 `STORE_OUT_OF_RANGE` (`details: { distanceMetres, serviceRadiusMetres }`) if the store's range does not cover `lat,lng` |
| `GET /stores/:id/products` | `lat,lng,categoryId?,q?,inStock?,page,pageSize` | Page<StoreProduct> (same range check) |
| `GET /stores/:id/products/:productId` | `lat,lng` | StoreProduct (same range check). 404 `NOT_FOUND` |
| `GET /search` | `q,lat,lng,type=stores|products,inStock?,sort=relevance|distance|price_asc|price_desc,page,pageSize` | Page<StoreSummary> or Page<StoreProduct> |
| `GET /search/popular` | `lat,lng` | `string[]` (popular search terms) |

### Cart (one cart per store)
A customer can shop at several stores at once. Each store has its own cart, its own checkout and its own order. Every cart call returns all of them:
```json
{ "shops": [{ "id": "cart_1", "store": { "id": "1", "name": "…" }, "fulfilment": "delivery | pickup",
              "items": [{ "productId": "p_tomato", "storeProductId": "sp_1", "name": "Tomato", "unitLabel": "1 kg", "imageUrl": null,
                          "price": 32, "quantity": 2, "lineTotal": 64, "availableQuantity": 18, "stockStatus": "in_stock" }],
              "itemCount": 2, "subtotal": 64 }],
  "shopCount": 1, "itemCount": 2, "subtotal": 64 }
```
Stores appear in the order they were added. Empty: `{ "shops": [], "shopCount": 0, "itemCount": 0, "subtotal": 0 }`. Totals are computed by the backend only.

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `GET /cart` | – | Carts | 401 |
| `POST /cart/items?lat&lng` | `{ storeId, productId, quantity, fulfilment? }` (`quantity` is added to any existing line; `fulfilment` is used when this call creates that store's cart) | Carts | 409 `OUT_OF_STOCK` / `QUANTITY_UNAVAILABLE` (`details.availableQuantity`) · 403 `STORE_OUT_OF_RANGE` · 409 `STORE_CLOSED` |
| `PATCH /cart/stores/:storeId/items/:productId` | `{ quantity }` (0 removes; a store with no items left disappears) | Carts | 409 `QUANTITY_UNAVAILABLE` |
| `PATCH /cart/stores/:storeId` | `{ fulfilment }` | Carts | 400 if the store doesn't offer it |
| `DELETE /cart/stores/:storeId` | – | Carts without that store | – |
| `DELETE /cart` | – | empty Carts | – |

Migration: unique key changes from `(user_id)` to `(user_id, store_id)` on the cart table; existing carts stay valid. `CART_STORE_CONFLICT` and `replaceCart` are gone.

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
- Newest first. Saved items are **always returned**, even when out of range; `inRange` (`false` = the store's range does not cover `lat,lng`, `null` when no point is sent) lets the app show "Not available at your current location" instead of hiding them. Out-of-range items can't be added to the cart (the cart endpoint enforces this anyway).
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
`POST /checkout/preview` — body `{ storeId, fulfilment?: "delivery" | "pickup", addressId?, latitude?, longitude? }`. Reads that store's cart; nothing is saved. Used by both the Cart and Checkout screens. 409 `CART_EMPTY` when the cart is empty.
```json
{ "cartId": "cart_1",
  "store": { "id": "1", "name": "…", "isOpen": true, "address": "…", "minOrderAmount": 100 },
  "fulfilment": "delivery",
  "fulfilmentOptions": { "delivery": { "available": true, "feeLabel": "₹20 delivery fee", "description": "…" },
                         "pickup":   { "available": true, "instructions": "…" } },
  "items": [ CartItem + { "issue": null | "OUT_OF_STOCK" | "QUANTITY_UNAVAILABLE" } ],
  "itemCount": 3,
  "addresses": [ Address + { "distanceMetres": 140, "eligible": true, "reason": null } ],   // every saved address, checked against THIS store's service range
  "address": Address | null,            // the requested addressId (delivery only)
  "pickup": { "storeAddress": "…", "instructions": "…", "latitude": 17.43, "longitude": 78.45,
              "slots": [{ "startsAt": "ISO-8601", "endsAt": "ISO-8601" }],                     // see Pickup
              "travel": { "distanceMetres": 239, "minutes": 5, "mode": "walk | ride", "isEstimate": true } | null } | null,
  "paymentMethods": [{ "id": "upi", "label": "UPI", "description": "…", "available": true }],  // delivery: upi, card, cod · pickup: upi only
  "priceLines": [{ "key": "subtotal", "amount": 120 }, { "key": "deliveryFee", "amount": 20, "label": null }],
  "total": 140,
  "couponsSupported": false,
  "canPlace": false,
  "blockers": [{ "code": "STORE_CLOSED | ITEM_UNAVAILABLE | BELOW_MINIMUM | ADDRESS_REQUIRED | ADDRESS_OUT_OF_RANGE", "message": "…", "details": {} }] }
```
If the requested `fulfilment` isn't offered, the cart's own fulfilment is used (`fulfilment` in the response says which). Coupons are not supported yet (`couponsSupported: false`); the app hides the coupon field until the backend supports them.

`GET /checkout/payment-methods?fulfilment=` → `[{ id, label, description, available }]`. `cod.available` follows the admin's setting.

### Place order (idempotent)
`POST /orders` with header **`Idempotency-Key: <uuid>`** (required, 400 `IDEMPOTENCY_KEY_REQUIRED` without it).
Body `{ storeId, fulfilment, addressId (delivery), pickupSlot (pickup: a slot's `startsAt`), paymentMethod: "upi" | "card" | "cod", instructions? (≤ 200 chars), expectedTotal }`.
- Success: **201** `Order`, and **that store's** cart is emptied. `cod` orders start as `placed`; `upi` / `card` orders start as `pending_payment` (see Payments). Stock is decremented at this moment, after re-checking it.
- **Same key + same body again** (e.g. a retry after a timeout): **200** with the *same* order and `meta.replayed: true` — never a second order. Keys are scoped to the user and kept for at least 24 h.
- Same key + different body: 422 `IDEMPOTENCY_KEY_REUSED`.
- `expectedTotal` ≠ current total: 409 `PRICE_CHANGED` (`details.total`) — the app re-fetches the preview and asks the shopper to review.
- Any preview blocker: 409 with that blocker's `code` (`details.blockers` lists all). 409 `CART_EMPTY`. 400 `VALIDATION_ERROR` (`fieldErrors`). 400 `PICKUP_SLOT_REQUIRED`. 409 `PICKUP_SLOT_UNAVAILABLE`.

The app creates one key per checkout attempt and **reuses it for every retry of that attempt**; it makes a new key only when the shopper changes something that affects the order (fulfilment, address, payment, instructions, total).

```json
// Order
{ "id": "ord_1", "orderNumber": "AM1001", "status": "placed", "statusHistory": [{ "status": "placed", "at": "ISO-8601" }],
  "fulfilment": "delivery", "store": { "id": "1", "name": "…", "address": "…" },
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

Status groups: active = pending_payment, placed, confirmed, preparing, ready, ready_for_pickup, assigned, picked_up, out_for_delivery · completed = delivered, collected · cancelled = cancelled, rejected · previous = completed + cancelled (the Previous tab). Cancel, tracking and delivery OTP come in F9.

Orders also carry `pickupSlot { startsAt, endsAt } | null`, `arrivedAt | null` and the store's `latitude` / `longitude`.

### Payments (UPI and card)
The gateway is PhonePe (`docs/PAYMENTS.md`). The mock runs these rules with a clearly labelled test step; **no money moves**. The rules:
- A prepaid order reserves its stock but is **invisible to the shop**, has **no OTP** and notifies nobody until the payment is verified **on the server** (the gateway's signed webhook or a server-side status check). The app can only read the status, never set it.
- After verification: status `placed`, the OTP is created, customer and shop are notified.
- A payment is open for 10 minutes. Cancelled or expired: the order becomes `cancelled`, the stock is released and the items go back into that store's cart.
- A paid order that is later cancelled or rejected gets `payment.status: "refund_pending"`, then `refunded` once the gateway confirms.
- Card numbers, CVV and UPI PINs never touch the app or this API; the customer enters them on the gateway's own page (`checkoutUrl`).

| Method & path | Success `data` | Errors |
|---|---|---|
| `GET /orders/:id/payment` | Payment | 409 `NOT_ONLINE_PAYMENT` · 404 |
| `POST /orders/:id/payment/start` `{ returnTo: "app" \| "web" }` | Payment with `checkoutUrl`: opens the gateway's page, or returns the open one | 409 `PAYMENT_CLOSED`, `PAYMENT_CHECKING`, `PAYMENT_TOO_MANY_TRIES` · 502 `PAYMENT_GATEWAY_FAILED` |
| `POST /payments/phonepe/webhook` | For PhonePe only | 401 |
| `POST /admin/orders/:id/refund` | Admin order; `refund { status: "requested \| processing \| done \| failed", amount, error, requestedAt, refundedAt, canRefund }` | 409 `NOTHING_TO_REFUND`, `REFUND_IN_PROGRESS` |
| `POST /orders/:id/payment/retry` | Payment (`pending` again, after `failed`) | 409 `PAYMENT_CLOSED` |
| `POST /orders/:id/payment/cancel` | Payment (`cancelled`) | 409 `PAYMENT_CLOSED` |
| `POST /orders/:id/payment/test-result` `{ result: "success" \| "failure" }` | Payment | **Dev mock only. Must not exist on a real backend** |

`Payment = { orderId, orderNumber, orderStatus, storeId, storeName, fulfilment, method, label, amount, status: "pending | failed | paid | cancelled | expired | refund_pending | refunded", reference, secondsLeft, gateway: "phonepe" \| null, sandbox, checkoutUrl, testMode }`

Table `app.payment_attempts`: one row per payment page opened, with its refund. Orders need `pickup_slot_start`, `pickup_slot_end`, `arrived_at` (all nullable) and the new status `pending_payment`.

### Pickup
- `slots` are 30-minute windows from the store's own opening hours on the next day it is open, starting at least 20 minutes from now. The chosen slot is checked again when the order is placed.
- `travel` is an estimate from straight-line distance (no routing provider yet); the app always shows it with "~".
- `POST /orders/:id/arrival` `{ latitude, longitude }` → `{ travel, arrived, shopNotifiedAt }`. Sent only while the pickup screen is open and the customer allowed location. Within 100 m the shop gets **one** `customer_arrived` notification. Only the arrival time is stored, never the position. 409 `NOT_TRACKABLE`.

### Reorder
`POST /orders/:id/reorder` → `{ storeId, added: [{ productId, name, quantity, reduced }], unavailable: [{ productId, name }], cart }`. Uses today's prices and stock. 409 `STORE_UNAVAILABLE` · `STORE_CLOSED` · `NOTHING_AVAILABLE`.

## Shopkeeper (F7)

Every `/shopkeeper/*` endpoint except `register` needs a session whose user has `role: "shopkeeper"` **and** `approvalStatus: "approved"`, and acts only on **that user's own store** (`user.storeId`). Errors: 401 · 403 `FORBIDDEN` (other role) · 403 `NOT_APPROVED` · 409 `STORE_NOT_READY` (approved but no store linked). Changes are visible to customers immediately through the existing catalogue endpoints (prices, stock, active flag, open/closed, hours, minimum order, delivery/pickup settings).

### Registration
**Replaced (shop applications, 2026-12-05):** `POST /shopkeeper/register` now answers 410 `GONE`. Applicants never choose a username or password; see **§Shop applications & credential allocation** below.

### Dashboard
`GET /shopkeeper/dashboard` → `{ store: { id, name, isOpen, availability, category, hoursLabel }, totals: { products, activeProducts, outOfStock, orders, completedOrders, sales }, today: { orders, revenue, completed }, newOrders, activeOrders, recentNew: ShopOrderSummary[] (≤5), lowStockCount, lowStock: ShopProduct[] (≤8, out-of-stock first) }`. "Today" = orders placed today (store time zone); revenue excludes cancelled/rejected orders. `totals` is all-time for the store: `products` excludes deleted products, `sales` sums completed orders only (delivered / collected).

**Store availability (2026-12-05):** `availability` is `open | closed | temporarily_unavailable`, set by the shopkeeper; `isOpen = availability == "open"` (kept for older clients). Every customer store payload (`StoreSummary`, store details, product-details store rows) carries both. Cart validation, checkout and `POST /orders` refuse a store that is not `open` with 409 `STORE_CLOSED` (`details.availability`; message says "temporarily unavailable" for that state).

### Store settings
`GET /shopkeeper/store` → `{ id, name, category, address, latitude, longitude, phone, isOpen, hours: [{ day: "mon".."sun", open: "HH:MM", close: "HH:MM", closed }] (always 7, Mon first), hoursLabel, minOrderAmount, serviceRadiusMetres, delivery: { available, fee, feeLabel, description }, pickup: { available, instructions } }`.
`PATCH /shopkeeper/store` — any of `name` (2–60), `phone`, `availability` (`open|closed|temporarily_unavailable`; `isOpen: true|false` still accepted and maps to open/closed), `minOrderAmount` (0–5000, integer ₹), `hours` (all 7 days; open < close), `delivery: { available, fee (0–200), description (≤120) }`, `pickup: { available, instructions (≤200) }`. At least one of delivery/pickup must stay available. Address and map location are **not** editable here (moving a store needs admin re-approval because it changes who the store serves). `serviceRadiusMetres` is refused here (400, `fieldErrors.serviceRadiusMetres`): range changes go through `POST /shopkeeper/store/service-range`. 400 `VALIDATION_ERROR` with `fieldErrors` (`name`, `phone`, `minOrderAmount`, `hours`, `deliveryFee`, `deliveryDescription`, `pickupInstructions`, `pickup`).

### Products & stock
```json
// ShopProduct = StoreProduct + 
{ "isActive": true, "lowStockThreshold": 5, "isLowStock": false, "isCustom": false, "subcategory": null, "imageUrl": "https://…" }
```
Catalogue products (`isCustom: false`) come from SamiBaz's master catalogue: the shop sets `price`, `mrp`, `isActive`, `lowStockThreshold` ("minimum stock"), and its own `unitLabel` and `description` (kept for that shop only; other shops and the admin keep the catalogue's). Shop-created products (`isCustom: true`) can also edit `name`, `brand`, `unitLabel`, `categoryId`, `subcategory` (≤40), `imageUrl` (from the upload endpoint), `description`. Inactive products are hidden from customers (and dropped from their favourites); an inactive item already in a cart is reported as unavailable at checkout.

| Method & path | Body / query | Success `data` | Errors |
|---|---|---|---|
| `GET /shopkeeper/products` | `q, categoryId, status=active|inactive, stock=in|low|out, lowStock=true, page, pageSize` | Page<ShopProduct> (active first, A–Z; deleted excluded) | – |
| `GET /shopkeeper/products/:storeProductId` | – | ShopProduct + `description` | 404 |
| `POST /shopkeeper/products` | `{ name, brand?, unitLabel, categoryId, subcategory?, imageUrl?, price, mrp?, description?, stock, lowStockThreshold?, isActive? }` | 201 ShopProduct | 400 `VALIDATION_ERROR` (`name, unitLabel, categoryId, subcategory, imageUrl, price, mrp, stock, description`) |
| `DELETE /shopkeeper/products/:storeProductId` | – (app confirms first) | `{ id, deleted: true }` | 404 (other store's / already deleted) |
| `POST /shopkeeper/uploads/product-image` | `{ contentType: image/jpeg|png|webp, base64 }` (≤ 5 MB decoded) | `{ imageUrl }` | 400 `VALIDATION_ERROR` (`fieldErrors.image`) · 413 |
| `PATCH /shopkeeper/products/:storeProductId` | partial, see above; `mrp ≥ price` | ShopProduct | 400 (details of catalogue products → `fieldErrors.name`) · 404 |
| `POST /shopkeeper/products/:storeProductId/stock` | `{ change: ±int (≠0, |n| ≤ 10000), reason: restock|damaged|correction|returned|sold_offline, note? (≤120) }` | ShopProduct | 400 · **409 `STOCK_NEGATIVE`** (`details.available`) — stock never goes below 0 |
| `GET /shopkeeper/products/:storeProductId/stock-history` | `page, pageSize` | Page<`{ id, at, change, reason, note, orderNumber, balance }`>, newest first | 404 |

History reasons also include `initial` (opening stock), `order` (−qty when a customer order is placed), `order_cancelled` (+qty when the shop rejects an order) and `deleted`.

**Stock filters:** `in` = stock > 0 · `low` = 0 < stock ≤ threshold (subset of `in`) · `out` = stock 0. "Mark out of stock" in the app is a stock change of `−availableQuantity` with reason `correction`, so it stays in the history. "Add stock" / "Refill" is the same endpoint with reason `restock`.

#### Products in several sizes
Products a shop adds itself, and catalogue products. On a catalogue product the sizes a shop adds belong to that shop only: they take their details from the catalogue, `isCustom` stays `false`, and shared details other than `description` can't be changed (400). Each size is a product of its own (own `productId`, price, MRP, stock, stock history), linked to the others; name, brand, category, description, subcategory and photo are shared. 2–10 sizes, names unique within the product (case ignored).

- **Create:** `POST /shopkeeper/products` with `sizes: [{ unitLabel, price, mrp?, stock, lowStockThreshold?, isActive? }]` instead of `unitLabel, price, mrp, stock`.
- **Change:** `PATCH /shopkeeper/products/:id` with shared details and/or `sizes`. An entry with an `id` changes that size (send only what changes; `stockChange`: a whole number added to the stock, never below 0, logged as `correction`; also without `sizes`; `/stock` takes other reasons), one without an `id` adds a size. Sizes left out stay as they are. All or nothing. Also turns a one-size product into several. Without `sizes`, the number fields and `unitLabel` change only that size; shared details change every size.
- **Remove:** `DELETE /shopkeeper/products/:id` removes that size; `?sizes=all` removes the product.
- **Errors:** `fieldErrors` keys are `sizes` (count, removed meanwhile) or `sizes.<index>.<field>`.
- **ShopProduct** gains `sizes: [{ id, productId, unitLabel, price, mrp, availableQuantity, stockStatus, lowStockThreshold, isLowStock, isActive }]` (hidden ones included; `[]` = one size). The shop's list has one row per product; a filter matches when any size does. Dashboard `totals.products` / `activeProducts` count products; `lowStock` and `outOfStock` count sizes.
- **StoreProduct** gains `variants: [{ id, productId, unitLabel, price, mrp, stockStatus, availableQuantity }]` (sizes on sale, this one included; `[]` = one size). Home, store and search lists have one entry per product: the cheapest size in stock (on Home, the size with the best deal or most stock). Cart and orders use the chosen size's `productId`; the limit per order applies to each size.
- **Admin:** one row per product with `sizesCount` (0 = one size); detail adds `sizes` (`storeName` = the shop that added this size to a catalogue product, else `null`) and `stores[].sizesCount`. `unitLabel` and `mrp` edits apply to that size, other edits to all; block and remove cover every size, and a size added later inherits a block.

**Delete:** soft delete (`store_products.deleted_at`): hidden from the shop list and customers, dropped from carts at checkout, kept for past orders and history. Every product route filters `store_id = user.storeId`, so a shop can never read, edit, stock or delete another store's product (404).

**Product images (real backend):** upload to object storage (S3/GCS) via the endpoint above or a pre-signed URL; validate type by magic bytes, re-encode/strip EXIF, max 5 MB; return a CDN URL. The dev mock returns a `data:` URL.

### Orders
`GET /shopkeeper/orders?status=new|active|completed|cancelled&page&pageSize` → Page<ShopOrderSummary `{ id, orderNumber, customerName, placedAt, itemCount, total, status, fulfilment, paymentStatusLabel, pickupVerified, pickupSlot, arrivedAt }`>, newest first. Orders in `pending_payment`, or cancelled before they were paid, are never returned (404 by id). Groups: new = placed · active = confirmed … out_for_delivery · completed = delivered, collected · cancelled = cancelled, rejected.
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
- Created when a **pickup** order is placed, i.e. once its payment is verified; delivery orders never get one (and pickup orders never get a delivery OTP).
- Returned only by the customer's `GET /orders/:id/pickup-otp`; never by shop, partner or admin endpoints.
- Verify and record in **one transaction** with a conditional update (`… WHERE id = :id AND status = 'ready_for_pickup' AND pickup_otp_verified_at IS NULL`), and `mark_collected` with `… AND pickup_otp_verified_at IS NOT NULL`, so two submissions can't both succeed.
- Suggested table `pickup_otps` (or columns on `orders`): `order_id`, `pickup_otp_hash`, `pickup_otp_salt`, `pickup_otp_sealed`, `pickup_otp_expires_at`, `pickup_otp_attempts`, `pickup_otp_verified_at`, `pickup_otp_verified_by` (shopkeeper user id), `pickup_otp_regenerations`; plus `orders.pickup_verified_at`, `orders.pickup_verified_by`.

Rejecting restores the stock and shows `rejectReason` to the customer. 409 `INVALID_TRANSITION` (`details.status`, `details.allowedActions`) when the order changed meanwhile.

### Earnings
`GET /shopkeeper/earnings?from=YYYY-MM-DD&to=YYYY-MM-DD` (default: last 7 days) → `{ from, to, commissionRate, orders, gross, commission, net, days: [{ date, orders, gross, commission, net }] }` for **completed** orders by completion date. `commission = round(total × commissionRate)`; the rate is set by admin (F10) — the dev mock uses a sample 5 %.

## Shop applications & credential allocation (2026-12-05)

Applicants have **no account** until an admin approves them. The admin allocates the username; the backend creates the account with a **temporary password** that must be changed at first login.

### Applicant (no auth)
- `GET /shopkeeper/service-range-options` → `{ options: [{ metres, allowed }], maxMetres, defaultMetres }`. `options` is always `100, 200, 300, 400, 500, 750, 1000, 2000, 3000, 5000`; `allowed = metres ≤ maxMetres` (admin setting, default **1000**).
- `POST /shopkeeper/applications` — `{ fullName (2–20, letters and spaces only, any script), phone (+91…), email?, store: { name (2–30; letters, digits, spaces and . , & ' - ( ) / # @ +), categories (1+ store type codes, each once), state (one of the 28 states and 8 Union Territories), city (2–40 letters; from the app's list for that state, or typed by the seller when not listed), area (2–40), addressLine1 (3–30), addressLine2? (≤ 30), pincode (6 digits, not starting 0), latitude, longitude, serviceRadiusMetres (one of the options, ≤ max) }, business?: { gstin? (15 chars: state code 01–38/97/99, PAN, entity number, Z, check character — format and check character are both verified), fssai? (14 digits) } }` → 201 OTP object + `applicationReference` ("AMS-XXXXXX"), purpose `application`. Any `username`/`password` in the body is ignored. Saved store fields also include `address` = "addressLine1, addressLine2, area" and `category` = the first type (for older readers); the store created on approval gets `category` = all type labels joined ("Grocery, Dairy") and that `address`. Admin views add `store.categories` and `store.categoryLabel`; applications sent before the address lines existed have only `address` and one `category`. Field errors: `fullName, phone, email, storeName, storeCategories, state, city, area, addressLine1, addressLine2, pincode, storeLocation, serviceRadius, gstin, fssai`. 409 `PHONE_EXISTS` (number already has an account) / `APPLICATION_EXISTS` (open application for this number). An application whose number is never verified is not shown to admins and is replaced by the next attempt.
- `POST /auth/otp/verify` for purpose `application` → `{ application: ApplicantView, statusToken }` (no tokens, no session). Status becomes `pending`.
- `POST /shopkeeper/applications/status-lookup` — `{ phone }` → OTP object (purpose `application_status`; identical response whether or not an application exists). Verify → `{ application: ApplicantView | null, statusToken | null }`.
- `POST /shopkeeper/applications/status` — `{ statusToken }` → ApplicantView. `POST /shopkeeper/applications/respond` — `{ statusToken, message (3–1000) }` answers the open information request. Tokens live 30 min, are sent in the body (never the URL); 401 `STATUS_TOKEN_EXPIRED`.
- `ApplicantView = { reference, status, submittedAt, decidedAt, rejectionReason, applicant: { fullName, phoneMasked }, store: { name, address, city, serviceRadiusMetres }, infoRequest: { id, message, requestedAt } | null, username (after approval), credentialsSentAt }`. Never contains a password.

**Statuses:** `pending` → `under_review` (admin opened a review or asked for information) → `approved` | `rejected`. `suspended` is shown when the approved owner account is suspended. Admin list filter `new` = pending and never opened.

### Admin
- `GET /admin/applications?type=store&status=open|new|pending|under_review|approved|rejected|suspended&q=` → rows `{ id, type, reference, status, isNew, awaitingApplicant, submittedAt, decidedAt, reason, applicant: { id, name, phoneMasked, username }, store: {…, categoryLabel, serviceRadiusMetres}, storeId }`.
- `GET /admin/applications/:id` → row + `applicant.phone`, `applicant.email`, `business`, `documents: []`, `infoRequests: [{ id, message, requestedAt, response, respondedAt }]`, `reviewStartedAt`, `credentialsSentAt`, `account: { id, username, suspended, mustChangePassword } | null`. Opening marks it viewed.
- `POST /admin/applications/:id/review` → `under_review`. `POST …/request-info` `{ message (5–500) }` → `under_review` + SMS to the applicant. `POST …/reject` `{ reason (3–300) }` (SMS with the reason). 409 `ALREADY_DECIDED` once approved/rejected.
- `POST /admin/applications/:id/approve` `{ username }` (store applications; `^[a-z][a-z0-9_]{2,19}$`, unique) → `{ application, credentials: { username, temporaryPassword, expiresAt, sentTo, channel: "sms" } }`. Creates the shopkeeper user + store (closed, pickup only, `serviceRadiusMetres` from the application). **`credentials` appears only in this response** (and in reset-access) and is also sent by SMS. 409 `USERNAME_TAKEN`, 400 `VALIDATION_ERROR` (`fieldErrors.username`).
- `GET /admin/usernames/available?username=&exceptUserId=` → `{ username, available, reason }`.
- `POST /admin/users/:id/reset-access` (approved shopkeepers) → `{ credentials }` as above; revokes every session; old password stops working.
- Suspend / reactivate: existing `POST /admin/users/:id/suspend` `{ suspended, reason }`.
- `PATCH /admin/settings` also accepts `maxServiceRadiusMetres` (one of the options). `GET /admin/settings` returns it with `serviceRangeOptions`.

### Login with a temporary password
- `POST /auth/login` works with the temporary password and returns `user.mustChangePassword: true`. The app shows only the "Set your password" screen; every `/shopkeeper/*` call answers 403 `PASSWORD_CHANGE_REQUIRED` until it is changed. Temporary passwords expire after **72 h** → 403 `TEMP_PASSWORD_EXPIRED` (admin resets access).
- `POST /auth/password/change` (auth) `{ currentPassword, newPassword }` → `{ accessToken, refreshToken, user }`; all older sessions are revoked. 400 `INVALID_CURRENT_PASSWORD`, `VALIDATION_ERROR` (weak / same as current).

### Security rules (backend must enforce)
- Passwords: **argon2id** (or bcrypt cost ≥ 12) with per-user salt; never stored or logged in plaintext; temporary passwords from a CSPRNG (12 chars, letters + digits, no look-alikes). The dev mock uses salted SHA-256 only because it runs on-device.
- `temporaryPassword` must be excluded from request/response logging; it is never returned by any GET.
- Only `role = admin` can review / approve / reject / reset; applicants cannot reach these routes. Usernames unique (case-insensitive unique index).
- Document uploads (GST/FSSAI certificates) are not in the draft yet; product photos use `POST /shopkeeper/uploads/product-image`.

### Database (PostgreSQL) – suggested columns
- `users`: existing columns + `password_hash`, `must_change_password boolean default false`, `temp_password_expires_at timestamptz null`, `suspended boolean`, unique index on `lower(username)`.
- `store_applications`: `id, reference unique, status (pending|under_review|approved|rejected; 'unverified' before OTP), applicant_name, applicant_phone, applicant_email, store_name, store_category, address, state, city, pincode, location geography(Point,4326), service_radius_meters int, gstin, fssai, submitted_at, viewed_at, review_started_at, decided_at, decided_by → users, reason, user_id → users null, store_id → stores null, credentials_sent_at`.
- `application_info_requests`: `id, application_id, message, requested_by, requested_at, response, responded_at`.
- `stores`: + `state, city, pincode, service_radius_meters int not null default 500` (per-store range, see §Store service range), `location geography(Point,4326)`.
- `platform_settings`: + `max_service_radius_meters int default 1000`.
- Phase B: `stores.availability text check (availability in ('open','closed','temporarily_unavailable')) default 'closed'`; `store_products`: + `subcategory varchar(40) null`, `image_url text null`, `deleted_at timestamptz null` (partial index `where deleted_at is null`).

## Store service range (2026-12-05)

Replaces the fixed 500 m rule. **Each store serves its own radius**, chosen at application time from `100, 200, 300, 400, 500, 750, 1000, 2000, 3000, 5000` m. The admin sets a **platform maximum** (`maxServiceRadiusMetres`, default 1000); a store's **effective radius = min(its approved radius, platform maximum)**. Stores created before this change default to 500 m.

A customer point P is served by store S when `distance(P, S.location) ≤ S.effective_radius` (boundary included). The backend applies this on every discovery, store, product, search, favourites, cart, checkout and order request; the app never decides it.

### Customer payloads
- `StoreSummary` (+ store details, which include it): `distanceMetres`, `serviceRadiusMetres` (= effective radius), `inServiceArea` (always `true` in discovery lists), `deliveryAvailable`, `pickupAvailable`, `availability`.
- `GET /home` and `POST /locations/serviceability` carry `serviceable` and `message`; when no store serves the point `message` is exactly: "No stores currently serve your selected location. Please try another delivery address."
- `403 STORE_OUT_OF_RANGE` (store page, product page, add to cart): message "This store doesn't deliver to your selected location.", `details: { distanceMetres, serviceRadiusMetres }`.

### Revalidation at checkout and order placement
- `POST /checkout/preview` and `POST /orders` accept optional `latitude, longitude` = the customer's selected shopping point (not part of the idempotency comparison).
- Blockers (preview) / 409 errors (orders, first blocker): `STORE_OUT_OF_RANGE` (store no longer covers the shopping point — e.g. its range was reduced after items were added), `ADDRESS_OUT_OF_RANGE` (delivery address outside the store's range; `details: { distanceMetres, serviceRadiusMetres }`), `STORE_UNAVAILABLE` (store deactivated), plus the existing `STORE_CLOSED`, `ITEM_UNAVAILABLE`, `BELOW_MINIMUM`, `ADDRESS_REQUIRED`.
- Each saved address in the preview has `eligible` / `reason` computed against **this** store's effective radius.

### Shopkeeper
- `GET /shopkeeper/store` adds `serviceRadiusMetres` (approved), `effectiveRadiusMetres`, `maxServiceRadiusMetres`, `serviceRangeOptions: [{ metres, allowed }]`, `serviceRangeRequest: { id, fromMetres, requestedMetres, reason, status: pending|approved|rejected|cancelled, requestedAt, decidedAt, decisionReason } | null` (pending one, else the latest).
- `POST /shopkeeper/store/service-range` `{ serviceRadiusMetres, reason? (≤300) }` → 201 request (status `pending`). The range does **not** change until an admin approves. 400 `VALIDATION_ERROR` (`serviceRadiusMetres`: not an option / above the maximum / same as current; `reason`) · 409 `RANGE_REQUEST_PENDING` (one open request per store).
- `DELETE /shopkeeper/store/service-range` → cancels the pending request (404 if none).

### Admin
- `GET /admin/range-requests?status=pending|approved|rejected|cancelled|all&page&pageSize` → Page<`{ id, status, store: { id, name, address, currentMetres }, owner: { id, name }, fromMetres, requestedMetres, reason, requestedAt, decidedAt, decisionReason }`>, newest first.
- `POST /admin/range-requests/:id/approve` → sets the store's radius; notifies the shopkeeper (`range_request_approved`). 409 `ABOVE_MAX_RANGE` if the request is above the current maximum, 409 `ALREADY_DECIDED`.
- `POST /admin/range-requests/:id/reject` `{ reason (3–300) }` → shopkeeper notified (`range_request_rejected`) with the reason.
- `GET /admin/dashboard` → `pending.rangeRequests`. Store rows/details add `availability`, `serviceRadiusMetres`, `effectiveRadiusMetres`.
- `PATCH /admin/settings { maxServiceRadiusMetres }` (one of the options) applies at once: larger stores are limited to it immediately; new applications and range requests above it are refused.

### PostGIS (real backend)
```sql
CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE stores
  ADD COLUMN location geography(Point, 4326) NOT NULL,
  ADD COLUMN service_radius_meters int NOT NULL DEFAULT 500
    CHECK (service_radius_meters IN (100,200,300,400,500,750,1000,2000,3000,5000));
CREATE INDEX stores_location_gix ON stores USING gist (location);

CREATE TABLE store_range_requests (
  id uuid PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES stores(id),
  requested_by uuid NOT NULL REFERENCES users(id),
  from_meters int NOT NULL,
  requested_meters int NOT NULL,
  reason text,
  status text NOT NULL CHECK (status IN ('pending','approved','rejected','cancelled')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES users(id),
  decision_reason text
);
CREATE UNIQUE INDEX one_pending_range_request ON store_range_requests (store_id) WHERE status = 'pending';

-- Discovery: stores whose own (capped) radius covers the point, nearest first.
-- The first ST_DWithin uses the constant platform maximum so the GiST index is used;
-- the second applies each store's own radius.
SELECT s.*, ST_Distance(s.location, p.pt) AS distance_m
FROM stores s,
     (SELECT ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography AS pt) p
WHERE s.is_active
  AND ST_DWithin(s.location, p.pt, :max_radius)
  AND ST_DWithin(s.location, p.pt, LEAST(s.service_radius_meters, :max_radius))
ORDER BY (s.availability = 'open') DESC, distance_m;
```
The same predicate (for the store id in the cart) is evaluated inside the order transaction for the shopping point and, for delivery, the address location. `geography` distances are in metres on the spheroid; the dev mock uses the haversine formula (≤0.5 % difference at these distances).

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
  "store": { "name", "address", "latitude", "longitude", "phone" },   // phone only while the order is active
  "destination": { "latitude", "longitude", "label" } | null,          // delivery only
  "partner": { "name", "vehicleType", "online", "phone",               // phone only during the delivery; use a masked (proxy) number
               "location": { "latitude", "longitude", "at" } | null,  // only while assigned / picked up / out for delivery
               "locationStale": true | false | null } | null,           // last fix older than 2 min
  "etaMinutes": 4 | null,                                               // estimate from the partner's live position; null when unknown or stale
  "pickupSlot": { "startsAt", "endsAt" } | null, "arrivedAt": "ISO-8601" | null,
  "pollAfterSeconds": 10, "updatedAt": "ISO-8601" }
```
**Live updates:** the app polls `/tracking` every `pollAfterSeconds` (10 s during an active delivery) while the screen is open and the app is in the foreground. When `SOCKET_URL` is configured the backend should push the same Tracking shape as `order:status` / `order:location` on room `order:<id>`; polling stays as the fallback. Banners: device offline, partner offline, partner location stale.

**Delivery code:** shown to the customer from `assigned` until delivered, together with how many tries the partner has left. It is the same 4-digit code the partner must enter (F8); it never appears in partner or shop responses.

Order objects also carry `cancelReason` (customer cancelled) and `rejectReason` (store rejected) when set.

## Admin (F10)

Every `/admin/*` endpoint needs `role: "admin"` (401 · 403 `FORBIDDEN`). Admin uses the normal login; on web the session should come from an httpOnly refresh cookie (open question Q7).

| Method & path | Body / query | Success `data` |
|---|---|---|
| `GET /admin/dashboard` | – | `{ stats: { users: { total, active, suspended }, customers, shopkeepers, stores: { total, active, suspended }, partners: { total, active }, products: { total, blocked } }, pending: { stores, partners, rangeRequests }, queue: Application[] (≤10) }`. No live orders: the admin panel doesn't run them |
| `GET /admin/applications` | `type=store|partner, status=pending|approved|rejected, page, pageSize` | Page<Application> |
| `POST /admin/applications/:id/approve` | – | Application. A **store** approval creates the store (closed, pickup only, 9–9 hours) linked to the owner; the shop finishes setup in Store settings. 409 `ALREADY_DECIDED` |
| `POST /admin/applications/:id/reject` | `{ reason }` (3–300; shown to the applicant on Pending approval) | Application. 400 · 409 |
| `GET /admin/stores` | `q, status=active|inactive, page` | Page<`{ id, name, category, address, isActive (admin switch), isLive (active **and** owner not suspended), isOpen, availability, effectiveRadiusMetres, owner: { id, name, phoneMasked, suspended } | null, orders, gmv, products }`>; `status` filters on `isLive` |
| `GET /admin/stores/:id` | – | store row + `latitude, longitude, hoursLabel, deactivateReason, recentOrders` |
| `POST /admin/stores/:id/status` | `{ active, reason? }` (reason required to deactivate) | store row. **Inactive stores are hidden from customers** (lists, search, store/product pages, cart) |
| `GET /admin/customers` · `/admin/shopkeepers` · `/admin/partners` | `q (name, username, phone, store), status=pending|active|suspended|rejected, sort=newest, page` | Page<`{ id, name, username, phoneMasked, role, status, approvalStatus, suspended, suspendReason, createdAt, orders, spent, vehicle, online, deliveries, deliveryState: available|delivering|offline|not_eligible, store: {…} | null }`> |
| `GET /admin/users/:id` | – | person row + `phone, phoneVerified, email, lastLoginAt, statusReason, statusChangedAt, activity (customers), application, history: [{ from, to, reason, at, by }], recentOrders, openOrders` |
| `GET /admin/users/:id/orders` | `page, pageSize` | Page<order row>: everything the person placed, sold or delivered |
| `POST /admin/users/:id/suspend` | `{ suspended, reason? }` (reason required to suspend) | person detail. Sessions are revoked at once; login returns 403 `ACCOUNT_SUSPENDED`; the change is kept in the history. **Shopkeeper:** store and products hidden, orders not yet accepted are cancelled and refunded, accepted ones are listed in `openOrders`. **Partner:** an order not yet collected returns to the offers; a collected one may still be delivered, then they are signed out. **Customer:** placed orders continue. 409 `INVALID_STATUS` unless active / suspended; 403 for admins |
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
| `GET /admin/products` | `q, categoryId, storeId, source=catalogue|shop, status=active|blocked|duplicate, page` | Page<`{ productId, name, brand, unitLabel, imageUrl, mrp, categoryId, categoryName, isCustom, storeName, storesCount, minPrice, maxPrice, stock, possibleDuplicate, blocked, blockReason }`> |
| `GET /admin/products/:id` | – | row + `description, subcategory, createdAt, stores: [{ storeId, storeName, storeIsLive, price, mrp, stock, stockStatus, isActive }]` |
| `PATCH /admin/products/:id` | any of `name, brand, unitLabel, categoryId, description, subcategory, imageUrl, mrp` | product detail |
| `POST /admin/products/:id/remove` | `{ reason }` | `{ productId, removed: true }`. Gone from every store and cart; past orders keep it |
| `POST /admin/products/:id/block` | `{ blocked, reason? }` (reason required to block) | product detail |
| `POST /admin/uploads/image` | `{ base64, contentType: image/jpeg|png|webp }` (≤ 5 MB) | 201 `{ imageUrl }` |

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
- Types: `order_placed, order_accepted, order_rejected, order_ready_pickup, order_collected, partner_assigned, out_for_delivery, order_delivered, order_cancelled_admin` (customer); `new_order, order_cancelled_by_customer, customer_arrived` (shop); `delivery_request` (rider); `application_approved, application_rejected` (shop/rider, always sent).
- Preference keys by role: customer `orderUpdates, offers` (offers defaults off), shopkeeper `newOrders`, delivery `deliveryRequests`, admin none.
- Push: the backend sends through the Expo push service to every registered token whose owner's preference allows the type. The app polls `GET /notifications` every 30 s while open and de-duplicates by `id`.

## Later phases
Store, product, cart, order, delivery, shopkeeper and admin endpoints are listed in `ARCHITECTURE.md` §5 and will be detailed here as each phase is built.

## Customer account, support and ratings

Customers only, unless noted. Codes are 6 digits by SMS, last 5 minutes, allow 5 tries and work once; at most 10 per number per hour (429 `RATE_LIMITED`). "User" is the user object above, which also has `hasPassword`.

| Method & path | Body | Success `data` | Errors |
|---|---|---|---|
| `PATCH /users/me` | `{ fullName?, username? }` | User | 409 `USERNAME_TAKEN` · 409 `USERNAME_CHANGE_TOO_SOON` (once per 30 days) |
| `POST /users/me/avatar` | `{ base64, contentType }` (≤ 5 MB) | User | 400 · 413 `FILE_TOO_LARGE` |
| `DELETE /users/me/avatar` | – | User | |
| `POST /users/me/phone` | `{ phone }` | OTP object (sent to the **new** number) | 429 `OTP_RESEND_TOO_SOON` |
| `POST /users/me/phone/confirm` | `{ verificationId, code }` | new tokens + `user`; all other sessions end | 409 `PHONE_EXISTS` (only after the code is right) |
| `POST /users/me/code` | `{ purpose: "set_password" \| "delete_account" }` | OTP object (sent to the account's number) | 409 `ACTIVE_ORDERS` |
| `POST /users/me/password` | `{ newPassword, verificationId, code }` | new tokens + `user` | 409 `PASSWORD_EXISTS` (then use `/auth/password/change`) |
| `POST /users/me/delete` | `{ verificationId, code }` | `{ deleted: true }` | 409 `ACTIVE_ORDERS` |
| `POST /orders/:id/review` | `{ rating: 1–5 }` | the order, with `rating` and `canReview` | 409 `ORDER_NOT_COMPLETED` · 409 `REVIEW_CLOSED` (30 days after completion) |
| `GET /support` (anyone) | – | `{ phone, email, hours }`, null when not set | |
| `GET /support/requests` (any signed-in role) | – | own requests with replies, paged | |
| `POST /support/requests` (any signed-in role) | `{ topic: "order" \| "payment" \| "account" \| "feedback" \| "other", message, orderId? }` | the request (201) | 404 (not your order) · 429 (10 per day) |

Admins: `GET /admin/support?status=open|answered|closed|all`, `GET /admin/support/:id`, `POST /admin/support/:id/reply` `{ reply }`, `POST /admin/support/:id/close`. `PATCH /admin/settings` also takes `supportPhone`, `supportEmail` and `supportHours`. The Admin Panel has no screens for these yet.

Deleting an account removes the profile, addresses, carts, favourites, notifications and support requests. Orders stay for the shops' records without the name, exact address or instructions.

## Live updates

`GET /notifications/live` → `{ url, key, topic }` for Supabase Realtime (broadcast event `changed`, empty payload), or `topic: null` where it isn't available (local server, mock). The message only means "ask the API again": no data travels over Realtime. The app keeps polling as a fallback. The project's Realtime settings must allow public channels (the default).

# APNA MART – Screen Inventory

☑ in F2 = verified against the dev mock backend (real backend pending).

Status legend: ☐ not started · ◐ in progress · ☑ verified. Every data screen implements loading / error+retry / empty / offline / success.
"Ref" = which part of the reference image drives the visual (L = left phone, C = centre, R = right, — = derived from the design language).

| # | Screen | Role | Phase | Ref | Main data (service) | Status |
|---|---|---|---|---|---|---|
| 1 | Splash | all | F2 | — | session restore (auth), role | ☑ |
| 2 | Onboarding ×3 | all | F2 | — | local flag | ☑ |
| 3 | Landing | all | F2 | C header style | – | ☑ |
| 4 | Location permission & picker | customer | F3 | — + glass map cards | device GPS, geocode (location), addresses | ☑ |
| 5 | Login | all | F2 | — | auth | ☑ |
| 6 | Signup | customer | F2 | — | auth, username check | ☑ |
| 7 | Phone OTP | all | F2 | — | auth otp | ☑ |
| 8 | Home | customer | F4 | **C** | stores/nearby, categories, banners, popular products | ☑ |
| 9 | Search | customer | F4 | C search bar | search, suggestions | ☑ |
| 10 | Categories | customer | F4 | **L** masonry | categories | ☑ |
| 11 | Nearby Stores | customer | F4 | C store rows | stores/nearby | ☑ |
| 12 | Store details / shopping | customer | F4 | C tiles + L cards | store, store products, cart | ☑ |
| 13 | Product details | customer | F5 | **R** | store product, store, more-from-store | ☑ |
| 14 | Favourites | customer | F5 | L/C cards | favourites | ☑ |
| 15 | Cart (one card per shop) | customer | F6 | — | cart | ☑ |
| 15a | Cart summary of one shop | customer | F6 | R action bar | cart, checkout preview | ☑ |
| 16 | Address management | customer | F3 | — | addresses, eligibility | ☑ |
| 17 | Checkout | customer | F6 | — | checkout preview, payment methods, orders | ☑ |
| 17a | Online payment | customer | F6 | — | order payment | ☑ (test mode; no gateway yet) |
| 18 | Order confirmation | customer | F6 | — | orders/:id | ☑ |
| 19 | My Orders | customer | F9* | — | orders | ☑ (Track button on active orders) |
| 20 | Order details | customer | F9 | — | orders/:id | ☑ (incl. cancel before acceptance) |
| 21 | Live tracking | customer | F9 | — + glass map cards | tracking, socket | ◐ (polling every 10 s; socket when SOCKET_URL exists) |
| 22 | Delivery OTP + success | customer | F9 | — | delivery-otp, socket | ☑ |
| 23 | Notifications (centre + settings + push) | customer, shopkeeper, delivery | F11 | — | notifications | ☑ (push needs a dev build + EAS project id) |
| 24 | Profile (+ language, settings, help, legal) | customer | F2/F11 | — | users/me | ☑ (help, privacy, terms = draft text until legal copy is supplied; Edit profile still placeholder) |
| 25 | Shopkeeper registration + pending | shopkeeper | F7 | — | shopkeeper/register | ☑ (photo/documents need an upload API) |
| 26 | Shop dashboard | shopkeeper | F7 | — | shopkeeper/dashboard | ☑ |
| 27 | Store management | shopkeeper | F7 | — | shopkeeper/store | ☑ (in Store settings) |
| 28 | Product management | shopkeeper | F7 | L cards | shopkeeper/products | ☑ |
| 29 | ~~Inventory~~ | shopkeeper | F7 | — | — | Removed: stock is changed from Products, Edit product and the Dashboard |
| 30 | Shop orders | shopkeeper | F7 | — | shopkeeper/orders | ☑ |
| 31 | Earnings | shopkeeper | F7 | — | earnings | ☑ |
| 32 | Store settings | shopkeeper | F7 | — | store, preferences | ☑ (notification prefs: More → Notification settings) |
| 33 | Partner registration + pending | delivery | F8 | — | delivery/register | ☑ (photo/ID need an upload API) |
| 34 | Partner dashboard | delivery | F8 | — | delivery status | ☑ (online/offline + offers) |
| 35 | Assigned orders | delivery | F8 | — | assignments | ☑ |
| 36 | Navigation | delivery | F8 | — | routing, assignment | ◐ (destination map + hand-off to phone maps; in-app route needs ROUTING_URL) |
| 37 | Pickup confirmation | delivery | F8 | — | assignment pickup | ☑ |
| 38 | Delivery completion + OTP entry | delivery | F8 | — | verify-otp | ☑ |
| 39 | Delivery history | delivery | F8 | — | history | ☑ |
| 40 | Admin login | admin | F10 | — | auth | ◐ (shared login; web httpOnly cookie = Q7) |
| 41 | Admin dashboard | admin | F10 | — | admin/dashboard | ☑ (counts + approvals queue) |
| 42 | Customers | admin | F10 | — | admin/customers | ☑ |
| 43 | Shopkeepers & stores | admin | F10 | — | admin/shopkeepers, stores, applications | ☑ |
| 44 | Products & categories | admin | F10b | — | admin/products, categories | ☑ (edit, hide, remove) |
| 45 | Banners | admin | F10 | — | admin/banners | ☑ (the live orders list was removed; single orders open from a person or store) |
| 46 | Delivery | admin | F10 | — | admin/delivery | ☑ |
| 47 | Commissions | admin | F10 | — | admin/commissions | ☑ (in Settings + Reports) |
| 48 | Reports | admin | F10 | — | reports | ☑ |
| 49 | Settings | admin | F10 | — | admin/settings | ☑ |
| + | Forgot / reset password | all | F2 | — | auth | ☑ |
| + | Pending approval (shopkeeper/delivery) | shop/delivery | F2 | — | users/me | ☑ |

\* My Orders list is needed right after F6 confirmation; I will build a basic version in F6 and complete it in F9.

Only one reference image exists, covering screens 8, 10, 13 (and patterns for 9, 11, 12, 14, 15). All other screens will be derived from the same tokens/components. If you have references for the shopkeeper, delivery, admin, auth or tracking screens, please add them before those phases.

# Shop App Flow (PDF) – implementation plan

Reference: `Shop app flow preview.pdf` (13 pages). It is used **for workflow only**; every screen is built from the
existing Identity v3 components and tokens (`docs/DESIGN_SYSTEM.md`).

## Constraint found first
There is **no real backend** in this repository. The app talks to `docs/API_CONTRACT_DRAFT.md` through the dev-only
mock in `frontend/src/services/devMocks`. All server rules below are therefore implemented in that mock and written
into the contract, which is how the project already works. There is no SQL database, so there are no SQL migrations;
older saved mock data is converted on load (single cart → one cart per shop).

## Reused as it is
OTP input, countdown, auth layout, map + geocoder, saved addresses, serviceability check, cart rows and steppers,
price breakdown, order timeline, delivery / pickup OTP service (CSPRNG, hashed, expiring, 5 tries), shop and rider
order state machines, notifications, per-shop service range, idempotent `POST /orders`.

## Changes by PDF page
| Page | Workflow | Work |
|---|---|---|
| 1 | Register: name, username, phone, OTP, terms | `POST /auth/otp/request`, `POST /auth/register` with OTP; inline OTP on Signup |
| 2 | Log in: phone + OTP, resend timer | Login opens on phone + OTP; password login stays one tap away (shop temporary passwords need it) |
| 3 | Confirm location on every open | Picker `confirm` mode: GPS, search, detected address, nearby shops on the map |
| 4 | Cart grouped by shop | One cart per shop on the server; Cart lists shops, each with its own checkout |
| 5 | One shop's cart | `ShopCart`: steppers, totals, pickup / delivery, shop address, travel estimate |
| 6 | Pickup | Time slots from shop hours, shop map, directions, UPI only |
| 7 | Pickup tracking | Live position, travel estimate, 4 stages, OTP, call, directions, arrival notice to the shop |
| 8 | Delivery | Address, UPI / card / COD, fee and total, payment verified before the shop sees the order |
| 9 | Delivery tracking | Estimate once a partner is assigned, 4 stages with times, OTP, call partner |
| 10 | My Orders | Active / Previous |
| 11–12 | Active order details | Payment ID, payment status, order ID, stages, directions |
| 13 | Previous order details | Payment block, Get help, Reorder |

## Server rules added
- `pending_payment` status: a prepaid order reserves stock but is invisible to the shop, gets no OTP and notifies nobody
  until the payment is verified. Failed, cancelled or expired (10 min) payments release the stock and restore the cart.
- Pickup: a slot is required and re-checked when the order is placed. Payment is UPI only.
- Travel time is an estimate from distance (no routing provider yet) and is always shown with "~".
- Arrival: the app sends the customer's position only while the pickup tracking screen is open; within 100 m the shop
  is notified once.
- Phone numbers for "Call" are returned only to the customer of an active order.

## Needs an external service (not faked)
SMS gateway, payment gateway (UPI / card), production map, geocoding and routing, push for closed apps, support contact.

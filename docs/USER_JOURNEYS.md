# APNA MART – User Journeys

## Customer
1. **First launch:** Splash → Onboarding (3, skippable) → Landing → Sign Up → Phone OTP (only says "sent" after backend confirms) → Location permission → (granted: GPS + reverse geocode, adjust pin) / (denied: search or drop pin manually) → Confirm → Home.
2. **Returning:** Splash restores session from SecureStore → saved location → Home. Token refresh fails → Login.
3. **Discover:** Home shows "N stores serve this location" (each store has its own service range) → category tile / store row / search → Store details. No store serves the point → "No stores currently serve your selected location. Please try another delivery address." + "Change location" (never a way to bypass it).
4. **Shop:** Store details → pick Home Delivery or Store Pickup (fees/instructions from backend) → add items (stepper) → fixed cart summary bar → product bottom sheet / product details. Adding from another store → backend returns conflict → confirm dialog "Replace cart?" → replace or cancel.
5. **Checkout:** Cart (totals from backend) → Checkout → select/confirm address (backend eligibility result shown) → instructions, coupon (if supported) → payment: COD → Place Order (button disabled + Idempotency-Key; retries reuse the same key) → Order confirmation (re-fetched from backend).
6. **Track:** Confirmation/My Orders → Tracking: timeline + map (delivery) or pickup lifecycle (pickup) via socket, polling fallback; banners for offline/partner offline/stale location. Customer sees delivery OTP (via approved channel) and reads it to the partner → backend marks delivered → socket event → "Order Delivered Successfully!".
7. **Manage:** Favourites, addresses, notifications, profile, language (en/te/hi), logout (clears SecureStore, disconnects socket, unregisters push token).

## Shopkeeper
1. Landing → "Sell on Apna Mart" → Registration (owner, store, category, map pin, image, documents if required) → OTP → **Pending approval** screen (polls/refreshes status; nothing else reachable).
2. Approved → Dashboard (today's/pending/completed orders, revenue, low stock, open/closed toggle).
3. New order (push + socket) → Orders › New → details → Accept / Reject (reason) → Preparing → Ready (pickup ready / handoff to partner). Only actions the backend lists as allowed are shown.
4. Products: add/edit/deactivate, store price, availability → Inventory: adjust stock (no negatives, backend-validated) → stock history.
5. Earnings with date filters; Store settings (hours, delivery/pickup config, pickup instructions, notifications).

## Delivery partner
1. Landing → "Deliver with Apna Mart" → Registration (identity, vehicle, photo) → OTP → Pending approval.
2. Approved → Dashboard → go Online (starts foreground location sharing with permission + explanation).
3. New assignment → Assigned → details (store, customer address, instructions) → Navigation (route to store) → Pickup confirmation → Navigation (route to customer) → Enter customer OTP → backend verifies → success / retry with remaining attempts message.
4. History with earnings (if applicable); go Offline (stops location updates).

## Admin (web + mobile responsive)
1. Admin login (separate entry, web) → Dashboard KPIs.
2. Store approvals: pending list → review details/documents → approve/reject (reason) → activate/deactivate.
3. Same for delivery partners; customer search → details → suspend.
4. Orders: filter, details, status history, failed orders, cancellations/disputes.
5. Catalogue: categories (images, order), products moderation.
6. Commissions, reports (date range), platform settings (radius rule display, approval rules, commission, payment methods, notifications, languages).

# Online payment (PhonePe)

UPI and card are paid on PhonePe's own page (Standard Checkout v2). They stay switched off until every setting below is there; cash on delivery works either way.

## How it works

1. The customer orders with UPI or card. The order waits as `pending_payment`, its stock is reserved and the shop can't see it.
2. **Pay** opens PhonePe's page: in the phone's browser from the app, in the same tab on the website. Afterwards the customer comes back to the order: "Confirming your payment…", then "Payment successful" and the order page.
3. When it is paid, PhonePe calls our webhook. The server then **asks PhonePe itself** whether that is true and compares the amount. Only then is the order placed: the shop is notified, the customer gets the OTP and open screens refresh at once.
4. If the webhook is lost, the open payment screen asks every 4 seconds and a background check runs while the API is in use.

| What happens | Result |
|---|---|
| Payment fails | The customer can try again (5 tries per order) |
| Not paid in about 10 minutes, or cancelled | Order cancelled, stock released, items back in the cart |
| Money arrives after that | Nothing goes to the shop; the refund waits for an admin |
| Paid order is rejected or cancelled | The refund waits for an admin |

**Refunds:** Admin → Dashboard → *Refunds to approve* → open the order → **Refund**. It shows "on its way" until PhonePe confirms, then "Refunded". A declined refund can be tried again.

All money arrives in Apna Mart's PhonePe account. Paying the shops their share is not automated.

## Connecting your account

1. Register at <https://business.phonepe.com/register>. PhonePe checks the business; its team tells you which documents it needs.
2. In the PhonePe Business dashboard turn **Test Mode on**. Under **Developer Settings → API keys** find the client id, client secret and client version (ask PhonePe if the version isn't shown).
3. Do this **after** step 4 is saved on Supabase: PhonePe calls the address at once, and it answers 404 while payments are off. **Developer Settings → Webhook → Create Webhook**, authentication type **SHA**, with a user name and password you choose:
   - URL: `https://lsszglgzwmuvapqubzhs.supabase.co/functions/v1/api/v1/payments/phonepe/webhook` (the Supabase copy of the API, because the free Render server sleeps and PhonePe waits only a few seconds)
   - Events: `checkout.order.completed`, `checkout.order.failed`, `pg.refund.completed`, `pg.refund.failed`
4. Enter these in **both** places, with the same values: Render → apna-mart-api → Environment, and Supabase → Edge Functions → Secrets. Never put them in the code, a chat or an email.

| Name | Value |
|---|---|
| `PHONEPE_ENV` | `sandbox` for testing, `production` for real money |
| `PHONEPE_CLIENT_ID`, `PHONEPE_CLIENT_SECRET`, `PHONEPE_CLIENT_VERSION` | from step 2 |
| `PHONEPE_WEBHOOK_USER`, `PHONEPE_WEBHOOK_PASSWORD` | from step 3 |
| `WEBSITE_URL` | `https://apna-mart-frontend-nu.vercel.app` |

5. Test in sandbox: a payment that works, one that fails, a refund. The payment page says "Test mode" while `PHONEPE_ENV` is `sandbox`. **In sandbox, orders are placed without real money**, so don't leave it on once real shops are selling.
6. Send PhonePe the test app for their sign-off. They then give production keys. Create a second webhook with Test Mode off, replace the keys, set `PHONEPE_ENV` to `production`, and pay and refund one small real order.

If UPI and card are still unavailable, the server log says which setting is missing.

## On this computer

`npm run dev` in `supabase/` uses a simulated PhonePe page (`dev/phonepe.mjs`): no account, no money. With the PhonePe variables set it uses PhonePe's sandbox, never production. `WEBSITE_URL` defaults to `http://localhost:8084`.

## Code

`supabase/functions/api/phonepe.js` (PhonePe's API), `payments.js` (paying, webhook, checks, refunds), table `app.payment_attempts` (one row per page opened), `supabase/tests/payments.test.mjs`.

PhonePe's documentation does not say how the webhook's hash is written. We expect hexadecimal and accept capitals and a `SHA256 ` prefix. If PhonePe reports failing webhooks (401) in sandbox, that is the place to look; payments are still confirmed by the checks in step 4.

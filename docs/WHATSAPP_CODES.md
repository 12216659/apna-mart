# Login codes on WhatsApp

Codes go out through Meta's WhatsApp Cloud API. Until every step is done, nothing changes for customers.

1. **Meta:** a WhatsApp account with a connected phone number, and a payment method.
   - A number already used in a WhatsApp app must leave it first. Do this last, once the business is verified: back up the chats, then in the app Settings → Account → **Delete my account**. The chat history is lost and the number can't be used in the app while the API uses it. It is free again after about 3 minutes.
   - Add the number in WhatsApp Manager and confirm it with the code from an SMS or call. Adding is not enough: it must also be **registered** for the Cloud API with a 6-digit PIN (keep it safe), and its status must be **Connected**.
2. **Template** (WhatsApp Manager → Message templates → Create): category **Authentication**, type **Copy code**, expiry **5 minutes**, security advice on. Wait until it is approved.
3. **Permanent token** (Business settings → System users): a system user with access to the app and the WhatsApp account; generate a token that never expires with `whatsapp_business_messaging`. It is a secret: put it only in Render and Supabase, never in the project or a chat.
4. **Settings**, the same in Render (Environment) and Supabase (Edge Functions → Secrets):

   | Name | Value |
   |---|---|
   | `WHATSAPP_PHONE_NUMBER_ID` | the number's **ID** (WhatsApp → API Setup), not the phone number |
   | `WHATSAPP_ACCESS_TOKEN` | the permanent token |
   | `WHATSAPP_TEMPLATE_NAME` | the approved template's name |
   | `WHATSAPP_TEMPLATE_LANGUAGE` | the template's language exactly as in Meta, e.g. `en_US` |

5. **Test:** first from this computer, in `supabase/`: `node scripts/test-whatsapp.mjs <phone number ID> [template] [language]` asks for the token (never shown or saved), sends one real code and checks it. It works with Meta's free test number too, for phones added there as recipients. Then on the live API: admin numbers are always sent a real code. Ask for a login code with the admin's number; it must arrive on WhatsApp and work.
6. **Switch on:** set `CHECK_LOGIN_CODES` to `true` in both places. From then on only the code that was sent passes. Never do this before step 5 works, or nobody can log in with a code.

If a code can't be sent, the API log has a line `Code to … failed: WhatsApp <status> (<Meta's error code>): …`. A number without WhatsApp gets no code and no error.

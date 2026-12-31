# Login codes on WhatsApp

**Why:** customers prove their mobile number with a 6-digit code. Codes were made but never sent, and any 6 digits passed.

**Approaches:** (1) Meta's WhatsApp Cloud API directly – chosen: no reseller, the account already exists. (2) WhatsApp through MSG91 or another reseller – one more contract and fee. (3) SMS only – needs DLT registration in India; can be added later as a backup.

**Design**
- `functions/api/whatsapp.js` sends the code with an approved *authentication* template that has a Copy code button. The API still makes, stores (hashed) and checks the code.
- WhatsApp is used when its settings are present, otherwise MSG91, otherwise nothing is sent.
- Checking is a hosting setting, `CHECK_LOGIN_CODES=true`, separate from sending. Admin numbers are always sent a real code, so an admin login is the live test before customers are switched over.
- A refused message undoes the request (502 `SMS_FAILED`), so the user can try again at once.
- The answer to the app has `channel` (`whatsapp`, `sms` or null), and the code screens then say "on WhatsApp". It stays null while codes aren't checked: a channel only for admins would reveal their numbers.
- Tokens and phone numbers are never logged.

**Limits:** Meta accepts a message before delivering it, so a number without WhatsApp gets no code and no error. Password login still works for such accounts. Temporary shop passwords and application news are not sent: each needs its own template.

// Texts login codes through MSG91 (https://docs.msg91.com/otp/sendotp). The API makes and checks the codes
// itself; MSG91 only delivers them, using an approved OTP template that contains ##OTP##.
const SEND_URL = 'https://control.msg91.com/api/v5/otp';
const TIMEOUT_MS = 8000;

/** → async (phone, code, minutes), or null while the key or the template is missing. */
export function msg91(authkey, templateId, { request = fetch } = {}) {
  if (!authkey || !templateId) return null;
  async function sendCode(phone, code, minutes) {
    const query = new URLSearchParams({ template_id: templateId, mobile: phone.replace(/\D/g, ''), otp: code, otp_expiry: String(minutes), realTimeResponse: '1' });
    const res = await request(`${SEND_URL}?${query}`, {
      method: 'POST',
      headers: { authkey, 'Content-Type': 'application/json' }, // the key goes in a header, never in the address
      body: '{}',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Refusals can come back as HTTP 200 with another `type`.
    const answer = await res.json().catch(() => null);
    if (!res.ok || answer?.type !== 'success') throw new Error(`MSG91 ${res.status}: ${String(answer?.message || 'no details').slice(0, 200)}`);
  }
  sendCode.channel = 'sms';
  return sendCode;
}

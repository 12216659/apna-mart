// Sends login codes on WhatsApp through Meta's Cloud API. The API makes and checks the codes itself; Meta only
// delivers them, using an approved authentication template with a "Copy code" button. Setup: docs/WHATSAPP_CODES.md
// https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/authentication-templates/copy-code-button-authentication-templates/
const GRAPH_URL = 'https://graph.facebook.com/v27.0';
const TIMEOUT_MS = 8000;

/** → async (phone, code), or null until the number, the token and the template are all set. `env(name)` → string | undefined */
export function whatsappFromEnv(env, { request = fetch } = {}) {
  const numberId = env('WHATSAPP_PHONE_NUMBER_ID');
  const token = env('WHATSAPP_ACCESS_TOKEN');
  const template = env('WHATSAPP_TEMPLATE_NAME');
  const language = env('WHATSAPP_TEMPLATE_LANGUAGE') || 'en_US'; // must be exactly the template's language in Meta
  if (!numberId || !token || !template) return null;

  async function sendCode(phone, code) {
    const parameters = [{ type: 'text', text: code }];
    const res = await request(`${GRAPH_URL}/${numberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone.replace(/\D/g, ''),
        type: 'template',
        template: {
          name: template,
          language: { code: language },
          components: [
            { type: 'body', parameters },
            { type: 'button', sub_type: 'url', index: '0', parameters }, // the Copy code button
          ],
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = await res.json().catch(() => null);
    if (res.ok && answer?.messages?.[0]?.id) return;
    const { code: reason = '-', message = 'no details' } = answer?.error || {};
    throw new Error(`WhatsApp ${res.status} (${reason}): ${String(message).replace(/\d{8,}/g, '…').slice(0, 200)}`);
  }
  sendCode.channel = 'whatsapp';
  return sendCode;
}

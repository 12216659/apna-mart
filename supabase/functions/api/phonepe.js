// PhonePe Payment Gateway, Standard Checkout v2 (https://developer.phonepe.com/payment-gateway). The customer
// pays on PhonePe's own page, so cards, CVVs and UPI PINs never come near this API. Amounts are in paise.
import { sha256 } from './lib.js';

const HOSTS = {
  sandbox: { auth: 'https://api-preprod.phonepe.com/apis/pg-sandbox', pg: 'https://api-preprod.phonepe.com/apis/pg-sandbox' },
  production: { auth: 'https://api.phonepe.com/apis/identity-manager', pg: 'https://api.phonepe.com/apis/pg' },
};
const TIMEOUT_MS = 8000;
const MODES = { upi: 'UPI', card: 'CARD' };

/** `refused`: PhonePe did not carry it out. Without it, nobody knows whether the request arrived. */
export class GatewayError extends Error {
  constructor(message, refused = false) {
    super(message);
    this.refused = refused;
  }
}

const sameText = (a, b) => {
  let different = a.length ^ b.length;
  for (let i = 0; i < b.length; i += 1) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
};

/**
 * The gateway, or null while any setting is missing (online payment then stays switched off).
 * `website` is where customers come back to; the webhook user and password are the ones typed into PhonePe's dashboard.
 */
export function phonepe({ clientId, clientSecret, clientVersion, webhookUser, webhookPassword, website, environment = 'sandbox', request = fetch }) {
  if (!clientId || !clientSecret || !clientVersion || !webhookUser || !webhookPassword || !website) return null;
  const hosts = HOSTS[environment || 'sandbox'];
  if (!hosts) throw new Error('PHONEPE_ENV must be "sandbox" or "production".');
  let token = null;

  async function send(url, options) {
    let res;
    try {
      res = await request(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      throw new GatewayError(`PhonePe did not answer: ${error?.message || error}`);
    }
    return { status: res.status, ok: res.ok, body: await res.json().catch(() => null) };
  }

  async function accessToken() {
    if (token && token.until > Date.now()) return token.value;
    const form = new URLSearchParams({ client_id: clientId, client_version: String(clientVersion), client_secret: clientSecret, grant_type: 'client_credentials' });
    const r = await send(`${hosts.auth}/v1/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() }).catch((error) => {
      throw new GatewayError(error.message, true); // the real request was never sent
    });
    if (!r.ok || !r.body?.access_token) throw new GatewayError(`PhonePe sign-in ${r.status}: ${r.body?.code || 'no details'}`, true);
    token = { value: r.body.access_token, until: Number(r.body.expires_at || 0) * 1000 - 60_000 };
    return token.value;
  }

  async function call(method, path, body) {
    const once = async () => send(`${hosts.pg}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `O-Bearer ${await accessToken()}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    let r = await once();
    if (r.status === 401) {
      token = null;
      r = await once();
    }
    if (r.ok && r.body) return r.body;
    throw new GatewayError(`PhonePe ${r.status}: ${[r.body?.code, r.body?.message].filter(Boolean).join(' ').slice(0, 200) || 'no details'}`, r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429);
  }

  const outcome = (r) => ({ state: r.state, amount: Number(r.amount), error: r.detailedErrorCode || r.errorCode || null });

  return {
    name: 'phonepe',
    sandbox: hosts === HOSTS.sandbox,
    website: website.replace(/\/+$/, ''),
    /** Opens a payment page. `expiresIn` is in seconds (PhonePe allows 300 to 3600). */
    async create({ id, amount, method, expiresIn, returnUrl }) {
      const r = await call('POST', '/checkout/v2/pay', {
        merchantOrderId: id,
        amount,
        expireAfter: expiresIn,
        paymentFlow: { type: 'PG_CHECKOUT', merchantUrls: { redirectUrl: returnUrl }, paymentModeConfig: { version: 'V2', enabledPaymentModes: [{ type: MODES[method] }] } },
      });
      if (!/^https?:\/\//.test(r.redirectUrl || '')) throw new GatewayError('PhonePe sent no payment page.');
      return { gatewayOrderId: r.orderId ?? null, url: r.redirectUrl };
    },
    /** → { state: PENDING | COMPLETED | FAILED, amount, transactionId, error } */
    async status(id) {
      const r = await call('GET', `/checkout/v2/order/${encodeURIComponent(id)}/status?details=true`);
      const details = r.paymentDetails || [];
      return { ...outcome(r), transactionId: (details.find((d) => d.state === 'COMPLETED') || details[0])?.transactionId ?? null };
    },
    refund: async ({ id, paymentId, amount }) => outcome(await call('POST', '/payments/v2/refund', { merchantRefundId: id, originalMerchantOrderId: paymentId, amount })),
    refundStatus: async (id) => outcome(await call('GET', `/payments/v2/refund/${encodeURIComponent(id)}/status`)),
    /** What a webhook is about, or null when it was not signed with our user and password. Its other contents are never trusted. */
    async webhook(headers, body) {
      const given = String(headers.authorization || '').replace(/^SHA256\s+/i, '').toLowerCase();
      if (!sameText(given, await sha256(`${webhookUser}:${webhookPassword}`))) return null;
      const about = body.payload || body;
      if (about.merchantRefundId) return { refundId: String(about.merchantRefundId) };
      return { paymentId: about.merchantOrderId ? String(about.merchantOrderId) : null };
    },
  };
}

const SETTINGS = {
  clientId: 'PHONEPE_CLIENT_ID',
  clientSecret: 'PHONEPE_CLIENT_SECRET',
  clientVersion: 'PHONEPE_CLIENT_VERSION',
  webhookUser: 'PHONEPE_WEBHOOK_USER',
  webhookPassword: 'PHONEPE_WEBHOOK_PASSWORD',
  website: 'WEBSITE_URL',
};
/** The gateway from environment settings. A mistake there switches online payment off; the shop itself keeps working. */
export function phonepeFromEnv(read, log) {
  const values = Object.fromEntries(Object.entries(SETTINGS).map(([key, name]) => [key, read(name) || '']));
  const missing = Object.keys(SETTINGS).filter((key) => !values[key]);
  if (missing.length) {
    if (values.clientId || values.clientSecret) log(`Online payment is off. Missing: ${missing.map((key) => SETTINGS[key]).join(', ')}`);
    return null;
  }
  try {
    return phonepe({ ...values, environment: read('PHONEPE_ENV') || 'sandbox' });
  } catch (error) {
    log(`Online payment is off. ${error.message}`);
    return null;
  }
}

// The same `api` as the Supabase Edge Function (functions/api), run as a Node web service (Render).
// Only this start file differs from functions/api/index.ts: the API code itself is shared and unchanged.
// The database, photo storage and live updates stay on Supabase.
//
// Started by render/server.mjs. Environment (set in Render; the two keys and DATABASE_URL are secrets, never commit them):
//   DATABASE_URL               Supabase Postgres, Transaction pooler (port 6543)
//   SUPABASE_URL               https://<project-ref>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY  secret key: photo uploads and live-update signals (server side only)
//   SUPABASE_ANON_KEY          publishable key: handed to the app to listen for live updates
//   OTP_SEAL_KEY               must be the same value the Supabase function uses (delivery/pickup codes)
//   EXPO_PUSH_ENABLED          "true" only with a build that has push credentials
//   CHECK_LOGIN_CODES          "true": only the code that was sent passes; otherwise any 6 digits do (admins excepted)
//   WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN (secret), WHATSAPP_TEMPLATE_NAME, WHATSAPP_TEMPLATE_LANGUAGE (default en_US)
//                              login codes on WhatsApp (docs/WHATSAPP_CODES.md); used instead of MSG91 once set
//   MSG91_AUTHKEY              secret: MSG91 key that texts the login codes
//   MSG91_TEMPLATE_ID          MSG91 OTP template; no codes are texted until both are set
//   PHONEPE_ENV                "sandbox" (default, no real money) or "production"
//   PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, PHONEPE_CLIENT_VERSION   secret: PhonePe -> Developer Settings -> API keys
//   PHONEPE_WEBHOOK_USER, PHONEPE_WEBHOOK_PASSWORD                     secret: chosen when creating the PhonePe webhook
//   WEBSITE_URL                the website customers return to after paying; UPI and card stay off until all of these are set
//   PORT                       set by Render
import { createServer } from 'node:http';

import { createApp } from '../functions/api/app.js';
import { msg91 } from '../functions/api/msg91.js';
import { phonepeFromEnv } from '../functions/api/phonepe.js';
import { whatsappFromEnv } from '../functions/api/whatsapp.js';

export const env = (name, fallback = '') => process.env[name] || fallback;
const BUCKET = 'images';

/** Builds the API on a `postgres` connection (or anything with the same unsafe/begin calls, for tests). */
export function makeHandler(sql, { log = (text) => console.log(text) } = {}) {
  const url = env('SUPABASE_URL').replace(/\/+$/, '');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const publicKey = env('SUPABASE_ANON_KEY');
  const adapter = (s) => ({ q: (text, values) => s.unsafe(text, values) });
  const later = (work) => work.catch((e) => log(`Background work failed: ${e?.message || e}`)); // Node keeps running

  async function publish(topics) {
    later(
      fetch(`${url}/realtime/v1/api/broadcast`, {
        method: 'POST',
        headers: { apikey: serviceKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: topics.map((topic) => ({ topic, event: 'changed', payload: {} })) }),
      }).then((r) => r.ok || log(`Realtime: ${r.status}`))
    );
  }

  async function sendPush(messages) {
    later(
      (async () => {
        for (let i = 0; i < messages.length; i += 100) {
          const res = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(messages.slice(i, i + 100)) });
          if (!res.ok) log(`Expo push: ${res.status}`);
        }
      })()
    );
  }

  return createApp({
    db: { ...adapter(sql), tx: (fn) => sql.begin((t) => fn(adapter(t))) },
    storage: {
      async put(path, bytes, contentType) {
        const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, 'Content-Type': contentType, 'Cache-Control': 'max-age=31536000' },
          body: bytes,
        });
        if (!res.ok) throw new Error(`Storage upload failed: ${res.status} ${await res.text()}`);
        return `${url}/storage/v1/object/public/${BUCKET}/${path}`;
      },
      /** Deletes one of our own uploads. Best effort: a leftover picture must not undo the change it belongs to. */
      async remove(publicUrl) {
        const path = publicUrl.split(`${url}/storage/v1/object/public/${BUCKET}/`)[1];
        if (!path) return;
        const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, { method: 'DELETE', headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey } }).catch(() => null);
        if (!res?.ok) log(`Could not delete ${path} from storage.`);
      },
    },
    config: { otpKey: env('OTP_SEAL_KEY', serviceKey), checkCodes: env('CHECK_LOGIN_CODES') === 'true' },
    live: publicKey ? { url, key: publicKey, publish } : null,
    push: env('EXPO_PUSH_ENABLED') === 'true' ? sendPush : null,
    payments: phonepeFromEnv(env, log),
    later: (work) => later(work()),
    sms: whatsappFromEnv(env) || msg91(env('MSG91_AUTHKEY'), env('MSG91_TEMPLATE_ID')),
    log,
  });
}

const CORS = {
  'Access-Control-Allow-Origin': '*', // safe: sessions travel in the Authorization header, never in cookies
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, Accept, Accept-Language, apikey, x-client-info',
  'Access-Control-Max-Age': '86400',
};
const MAX_BODY = 8 * 1024 * 1024; // above the API's own 7 MB limit, so the API gives the friendly message

/**
 * Node HTTP server around the API. Answers /api/v1/... like the Supabase function.
 * `check` asks the database something: while that fails, /healthz answers 503 and Render restarts the service.
 */
export function makeServer(handle, { check = async () => {}, checkSeconds = 4 } = {}) {
  const healthy = async () => {
    let timer;
    const late = new Promise((resolve) => (timer = setTimeout(resolve, checkSeconds * 1000, false)));
    const answer = Promise.resolve(check()).then(() => true, () => false);
    return Promise.race([answer, late]).finally(() => clearTimeout(timer));
  };
  return createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS).end();
      return;
    }
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (pathname === '/' || pathname === '/healthz') {
      const ok = pathname === '/' || (await healthy());
      res.writeHead(ok ? 200 : 503, { ...CORS, 'Content-Type': 'text/plain' }).end(ok ? 'ok' : 'The database does not answer.');
      return;
    }
    let rawBody = '';
    if (req.method !== 'GET') {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) {
          res.writeHead(413, { ...CORS, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error: { code: 'FILE_TOO_LARGE', message: 'This request is too large.' } }));
          return;
        }
        chunks.push(chunk);
      }
      rawBody = Buffer.concat(chunks).toString('utf8');
    }
    const { status, body } = await handle({
      method: req.method,
      path: pathname.replace(/^.*?\/api\/v1/, ''),
      query: Object.fromEntries(searchParams),
      headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(', ') : v])),
      rawBody,
    });
    res.writeHead(status, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
  });
}

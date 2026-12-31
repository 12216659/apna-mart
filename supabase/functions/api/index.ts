// Supabase Edge Function `api`. Deployed with verify_jwt off: the app uses its own sessions, checked
// against the database on every request (see session.js).
import postgres from 'npm:postgres@3.4.7';
import { createApp } from './app.js';
import { msg91 } from './msg91.js';
import { phonepeFromEnv } from './phonepe.js';
import { DRIVER, createPool } from './pool.js';
import { whatsappFromEnv } from './whatsapp.js';

const url = Deno.env.get('SUPABASE_URL')!;
// Newer projects provide secret keys as JSON; older ones the service_role key. Server-side only.
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
const serviceKey: string = secretKeys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Safe to hand to the app: it only opens the Realtime connection.
const publicKey: string = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default || Deno.env.get('SUPABASE_ANON_KEY') || '';
const BUCKET = 'images';

const open = () => postgres(Deno.env.get('SUPABASE_DB_URL')!, { ...DRIVER, max: 6 });
const sql = createPool(open, { limit: 3, seconds: 15, log: (text: string) => console.log(text) });
// deno-lint-ignore no-explicit-any
const adapter = (s: any) => ({ q: (text: string, values: unknown[]) => s.unsafe(text, values) });

/** Expo's push service takes up to 100 messages per request. Runs after the response is sent. */
// deno-lint-ignore no-explicit-any
async function sendPush(messages: any[]) {
  const send = async () => {
    for (let i = 0; i < messages.length; i += 100) {
      const res = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(messages.slice(i, i + 100)) });
      if (!res.ok) console.log(`Expo push: ${res.status}`);
    }
  };
  afterResponse(send().catch((e) => console.log(`Expo push: ${e?.message}`)));
}

// deno-lint-ignore no-explicit-any
const afterResponse = (work: Promise<unknown>) => (globalThis as any).EdgeRuntime.waitUntil(work);

async function publish(topics: string[]) {
  const send = fetch(`${url}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers: { apikey: serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: topics.map((topic) => ({ topic, event: 'changed', payload: {} })) }),
  });
  afterResponse(send.then((r) => r.ok || console.log(`Realtime: ${r.status}`), (e) => console.log(`Realtime: ${e?.message}`)));
}

const handle = createApp({
  // deno-lint-ignore no-explicit-any
  db: { ...adapter(sql), tx: (fn: any) => sql.begin((t: any) => fn(adapter(t))) },
  storage: {
    async put(path: string, bytes: Uint8Array, contentType: string) {
      const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, 'Content-Type': contentType, 'Cache-Control': 'max-age=31536000' },
        body: bytes as BodyInit,
      });
      if (!res.ok) throw new Error(`Storage upload failed: ${res.status} ${await res.text()}`);
      return `${url}/storage/v1/object/public/${BUCKET}/${path}`;
    },
    /** Deletes one of our own uploads. Best effort: a leftover picture must not undo the change it belongs to. */
    async remove(publicUrl: string) {
      const path = publicUrl.split(`${url}/storage/v1/object/public/${BUCKET}/`)[1];
      if (!path) return;
      const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, { method: 'DELETE', headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey } }).catch(() => null);
      if (!res?.ok) console.log(`Could not delete ${path} from storage.`);
    },
  },
  config: { otpKey: Deno.env.get('OTP_SEAL_KEY') || serviceKey, checkCodes: Deno.env.get('CHECK_LOGIN_CODES') === 'true' },
  live: publicKey ? { url, key: publicKey, publish } : null,
  // Off until `supabase secrets set EXPO_PUSH_ENABLED=true`: needs a build with push credentials.
  push: Deno.env.get('EXPO_PUSH_ENABLED') === 'true' ? sendPush : null,
  // WhatsApp when it is set up, else SMS; off until all settings of one of them are there
  sms: whatsappFromEnv((name: string) => Deno.env.get(name)) || msg91(Deno.env.get('MSG91_AUTHKEY'), Deno.env.get('MSG91_TEMPLATE_ID')),
  payments: phonepeFromEnv((name: string) => Deno.env.get(name), (text: string) => console.log(text)), // off until all its secrets are set
  later: (work: () => Promise<void>) => afterResponse(work()),
  log: (text: string) => console.log(text),
});

const CORS = {
  'Access-Control-Allow-Origin': '*', // safe: sessions travel in the Authorization header, never in cookies
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, Accept, Accept-Language, apikey, x-client-info',
  'Access-Control-Max-Age': '86400',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const { pathname, searchParams } = new URL(req.url);
  const { status, body } = await handle({
    method: req.method,
    path: pathname.replace(/^.*?\/api\/v1/, ''),
    query: Object.fromEntries(searchParams),
    headers: Object.fromEntries(req.headers),
    rawBody: req.method === 'GET' ? '' : await req.text(),
  });
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
});

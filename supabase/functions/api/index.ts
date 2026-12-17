// Supabase Edge Function `api`. Deployed with verify_jwt off: the app uses its own sessions, checked
// against the database on every request (see session.js).
import postgres from 'npm:postgres@3.4.7';
import { createApp } from './app.js';

const url = Deno.env.get('SUPABASE_URL')!;
// Newer projects provide secret keys as JSON; older ones the service_role key. Server-side only.
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
const serviceKey: string = secretKeys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BUCKET = 'images';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10 });
// deno-lint-ignore no-explicit-any
const adapter = (s: any) => ({ q: (text: string, values: unknown[]) => s.unsafe(text, values) });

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
  },
  config: { otpKey: Deno.env.get('OTP_SEAL_KEY') || serviceKey },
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

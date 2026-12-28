// Local API server: `npm run dev` in this folder, then point the app at http://localhost:54330/api/v1.
// Data is kept in <home>/.apna-mart/dev-db between runs (outside the project: a synced folder can damage it); `npm run dev -- --reset` starts from the sample data again.
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { phonepe, phonepeFromEnv } from '../functions/api/phonepe.js';
import { createBackend } from './backend.mjs';
import { SIMULATED_KEYS, phonepeSimulator } from './phonepe.mjs';

const port = Number(process.env.PORT) || 54330;
const testing = process.argv.includes('--test'); // in memory, quiet, and can be reset over HTTP
const dataDir = testing ? undefined : process.env.DEV_DB_DIR || join(homedir(), '.apna-mart', 'dev-db');
const assets = new URL('../../frontend/assets/', import.meta.url);
if (dataDir && process.argv.includes('--reset')) await rm(dataDir, { recursive: true, force: true });

// Payments: PhonePe's own sandbox when its keys are in the environment, else a simulated PhonePe page on this server.
const website = process.env.WEBSITE_URL || 'http://localhost:8084'; // the app started as `apna-mart-web-api`
const realKeys = !testing && phonepeFromEnv((name) => (name === 'WEBSITE_URL' ? website : name === 'PHONEPE_ENV' ? 'sandbox' : process.env[name]), console.log); // never real money from here
const simulator = testing || realKeys ? null : phonepeSimulator({ origin: `http://localhost:${port}`, refundsTake: 5000, webhook: (headers, body) => backend.handle({ method: 'POST', path: '/payments/phonepe/webhook', headers, rawBody: JSON.stringify(body) }) });
const payments = realKeys || (simulator && phonepe({ ...SIMULATED_KEYS, website, request: simulator.request }));

const devLog = [];
const options = { dataDir, payments: payments || null, imageBase: process.env.IMAGE_BASE || `http://localhost:${port}`, log: (text) => (testing ? devLog.push(text) : console.log(text)) };
if (dataDir) await mkdir(join(dataDir, '..'), { recursive: true });
const backend = await createBackend(options).catch(async (error) => {
  // Being killed in the middle of a write can leave the files unreadable. Keep them aside and start again.
  if (!dataDir) throw error;
  const aside = `${dataDir}-damaged-${Date.now()}`;
  await rename(dataDir, aside);
  console.log(`The local database could not be opened (${error.message}). Moved to ${aside}; starting from the sample data.`);
  return createBackend(options);
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, Accept, Accept-Language',
};

const server = createServer(async (req, res) => {
  const send = (status, body, type = 'application/json; charset=utf-8') => res.writeHead(status, { ...CORS, 'Content-Type': type, 'Cache-Control': type.startsWith('image') ? 'max-age=3600' : 'no-store' }).end(body);
  const { pathname, searchParams } = new URL(req.url, `http://localhost:${port}`);
  if (req.method === 'OPTIONS') return send(204);
  const sample = /^\/dev-catalog\/([a-z0-9_]+\.png)$/.exec(pathname);
  if (sample) return readFile(new URL(`dev-catalog/${sample[1]}`, assets)).then((png) => send(200, png, 'image/png'), () => send(404, 'Not found', 'text/plain'));
  if (pathname.startsWith('/images/')) {
    const image = backend.images.get(pathname.slice(8)); // uploads live in memory: gone after a restart
    return image ? send(200, Buffer.from(image.bytes), image.type) : send(404, 'Not found', 'text/plain');
  }
  if (testing && pathname === '/test/reset') return backend.reset().then(() => send(200, '{}'));
  if (testing && pathname === '/test/users') {
    const users = await backend.db.q("select id, username, phone, role, status, status = 'suspended' as suspended, password_hash from app.users", []);
    return send(200, JSON.stringify(users));
  }
  let rawBody = '';
  for await (const chunk of req) rawBody += chunk;
  const paying = simulator && /^\/phonepe\/([\w-]+)$/.exec(pathname);
  if (paying) {
    const page = simulator.page(paying[1]);
    if (!page) return send(404, 'No such payment (the simulator forgets them when it restarts).', 'text/plain');
    if (req.method !== 'POST') return send(200, page, 'text/html; charset=utf-8');
    await simulator.pay(paying[1], new URLSearchParams(rawBody).get('state') === 'COMPLETED' ? 'COMPLETED' : 'FAILED');
    return res.writeHead(303, { Location: simulator.orders.get(paying[1]).returnUrl }).end();
  }
  const path = pathname.replace(/^.*?\/api\/v1/, '');
  const started = Date.now();
  const { status, body } = await backend.handle({ method: req.method, path, query: Object.fromEntries(searchParams), headers: req.headers, rawBody });
  if (!testing) console.log(`${req.method} ${path} ${status} ${Date.now() - started}ms`);
  else res.setHeader('x-dev-log', encodeURIComponent(JSON.stringify(devLog.splice(0))));
  return send(status, JSON.stringify(body));
});
server.listen(port, () => console.log(`Apna Mart API (local) on http://localhost:${port}/api/v1 – sample accounts: customer_dev, shop_dev, rider_dev, admin_dev`));
const stop = () => server.close(() => backend.close().then(() => process.exit(0)));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

// Local API server: `npm run dev` in this folder, then point the app at http://localhost:54330/api/v1.
// Data is kept in <home>/.apna-mart/dev-db between runs (outside the project: a synced folder can damage it); `npm run dev -- --reset` starts from the sample data again.
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { createBackend } from './backend.mjs';

const port = Number(process.env.PORT) || 54330;
const testing = process.argv.includes('--test'); // in memory, quiet, and can be reset over HTTP
const dataDir = testing ? undefined : process.env.DEV_DB_DIR || join(homedir(), '.apna-mart', 'dev-db');
const assets = new URL('../../frontend/assets/', import.meta.url);
if (dataDir && process.argv.includes('--reset')) await rm(dataDir, { recursive: true, force: true });

const devLog = [];
const options = { dataDir, imageBase: process.env.IMAGE_BASE || `http://localhost:${port}`, log: (text) => (testing ? devLog.push(text) : console.log(text)) };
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

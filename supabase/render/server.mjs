// Render start command: `node render/server.mjs` (Root Directory: supabase). See render/api.mjs.
import postgres from 'postgres';

import { createPool } from '../functions/api/pool.js';
import { env, makeHandler, makeServer } from './api.mjs';

for (const name of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
  if (!process.env[name]) {
    console.error(`Missing environment variable ${name}. Set it in Render -> Environment.`);
    process.exit(1);
  }
}

const open = () => postgres(env('DATABASE_URL'), { prepare: false, max: 10, idle_timeout: 20, connect_timeout: 10 });
const sql = createPool(open, { limit: 5, seconds: 15, log: (text) => console.log(text) });
const port = Number(env('PORT', '10000'));
makeServer(makeHandler(sql), { check: () => sql.unsafe('select 1', []) }).listen(port, () => console.log(`Apna Mart API listening on ${port}`));

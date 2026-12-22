// The real API (functions/api) on an in-process Postgres (PGlite): for local development and tests.
// No Docker, no account and no network needed. Same migrations, same handlers, same SQL as production.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

import { createApp } from '../functions/api/app.js';
import { seedAccounts } from '../seed/accounts.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
export const DEV_PASSWORD = 'Test@1234'; // local sample accounts only; never used on a hosted project

/** Migrations that only make sense on Supabase itself (storage buckets …) are marked with this comment. */
const HOSTED_ONLY = '-- hosted-only';
const FIRST_SCHEMA = '20261216133331_core_schema.sql';

export async function createBackend({ dataDir, imageBase = 'http://localhost:54330', log = () => {}, push = null, live = null, sms = null, devSwitches = true, seed = true } = {}) {
  const pg = await PGlite.create({ dataDir, extensions: { pg_trgm } });
  const adapter = (x) => ({ q: async (text, values) => (await x.query(text, values)).rows });
  const db = { ...adapter(pg), tx: (fn) => pg.transaction((t) => fn(adapter(t))) };

  const fresh = !(await db.q("select 1 from information_schema.schemata where schema_name = 'app'", [])).length;
  // Applied migrations are remembered, so a database kept between runs gets the new ones too.
  // Databases made before this list existed already have the first schema.
  await pg.exec('create table if not exists public.dev_migrations (file text primary key)');
  if (!fresh) await db.q('insert into public.dev_migrations values ($1) on conflict do nothing', [FIRST_SCHEMA]);
  const applied = new Set((await db.q('select file from public.dev_migrations', [])).map((r) => r.file));
  for (const file of readdirSync(new URL('migrations/', ROOT)).sort()) {
    const sql = read(`migrations/${file}`);
    if (applied.has(file) || sql.startsWith(HOSTED_ONLY)) continue;
    await pg.transaction(async (t) => {
      await t.exec(sql);
      await t.query('insert into public.dev_migrations values ($1)', [file]);
    });
  }
  const seedData = async () => {
    await pg.exec(read('seed/catalogue.sql'));
    // The sample pictures are served by the dev server straight from the app's assets folder.
    await pg.exec(`
      update app.products set image_url = '${imageBase}/dev-catalog/' || id || '.png' where image_url is null and owner_store_id is null;
      update app.categories set image_url = '${imageBase}/dev-catalog/' || id || '.png' where image_url is null;
      update app.banners set image_url = '${imageBase}/dev-catalog/' || id || '.png' where image_url is null;
      update app.stores set logo_url = '${imageBase}/dev-catalog/' || id || '_logo.png', cover_url = '${imageBase}/dev-catalog/' || id || '_cover.png' where id like 'st_dev%';`);
    await seedAccounts(db.q, DEV_PASSWORD);
    if (devSwitches) await pg.exec('update app.platform_settings set log_sms = true, test_payments = true');
  };
  if (fresh && seed) await seedData();

  const images = new Map();
  const handle = createApp({
    db,
    storage: {
      async put(path, bytes, type) {
        images.set(path, { bytes, type });
        return `${imageBase}/images/${path}`;
      },
      async remove(url) {
        images.delete(url.split('/images/')[1]);
      },
    },
    config: { otpKey: 'local-development-only' },
    push,
    live,
    sms,
    log,
  });

  return {
    pg,
    db,
    images,
    handle,
    /** Back to freshly seeded data (tests). */
    async reset() {
      const tables = (await db.q("select string_agg(format('app.%I', tablename), ', ') as t from pg_tables where schemaname = 'app' and tablename <> 'platform_settings'", []))[0].t;
      await pg.exec(`truncate ${tables} restart identity cascade; alter sequence app.order_number_seq restart; alter sequence app.store_number_seq restart;
        update app.platform_settings set commission_rate = default, partner_pay = default, cod_enabled = default, max_service_radius_metres = default, test_payments = default, log_sms = default, support_phone = default, support_email = default, support_hours = default;`);
      images.clear();
      await seedData();
    },
    close: () => pg.close(),
  };
}

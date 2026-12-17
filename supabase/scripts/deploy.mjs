// npm run deploy            – new migrations + the `api` function
// npm run deploy -- --sample – also the sample catalogue and its pictures (safe to repeat; creates no accounts)
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { API_URL, PROJECT, cli, runSql } from './cli.mjs';

cli('link'); // also finds the IPv4 pooler: the direct database address is IPv6 only
cli('db', 'push');
cli('functions', 'deploy', 'api', '--no-verify-jwt', '--use-api');
if (process.argv.includes('--sample')) {
  // Copied to a folder called `sample` first: the two preview sheets are unused and over the bucket's 1 MB limit.
  const pictures = new URL('../.temp/sample', import.meta.url);
  rmSync(pictures, { recursive: true, force: true });
  cpSync(new URL('../../frontend/assets/dev-catalog', import.meta.url), pictures, { recursive: true, filter: (f) => !/(catalog-preview|reference-grid)\.png$/.test(f) });
  cli('storage', 'cp', '-r', 'supabase/.temp/sample', 'ss:///images', '--experimental');
  const base = `https://${PROJECT}.supabase.co/storage/v1/object/public/images/sample`;
  runSql(`${readFileSync(new URL('../seed/catalogue.sql', import.meta.url), 'utf8')}
update app.products set image_url = '${base}/' || id || '.png' where image_url is null and owner_store_id is null;
update app.categories set image_url = '${base}/' || id || '.png' where image_url is null;
update app.banners set image_url = '${base}/' || id || '.png' where id in ('bn_veg', 'bn_staples') and image_url is null;
update app.stores set logo_url = '${base}/' || id || '_logo.png', cover_url = '${base}/' || id || '_cover.png' where id like 'st\\_dev%' and logo_url is null;`);
}
const res = await fetch(`${API_URL}/categories`);
console.log(`\n${API_URL}/categories → ${res.status}`);
if (!res.ok) process.exit(1);

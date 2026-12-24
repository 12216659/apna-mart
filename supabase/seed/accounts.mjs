// Sample accounts: one per role, plus a pending shopkeeper and partner for the approvals queue.
// The password is chosen by the caller and only its hash is stored. `node seed/accounts.mjs <password>`
// prints the SQL for a hosted project – use a strong private password there, never the local one.
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../functions/api/lib.js';

const ACCOUNTS = [
  ['usr_customer_dev', 'customer', 'active', 'Dev Customer', 'customer_dev', '+919000000001'],
  ['usr_shop_dev', 'shopkeeper', 'active', 'Dev Shopkeeper', 'shop_dev', '+919000000002'],
  ['usr_shop_pending', 'shopkeeper', 'pending', 'Pending Shopkeeper', 'shop_pending', '+919000000003'],
  ['usr_rider_dev', 'delivery', 'active', 'Dev Rider', 'rider_dev', '+919000000004'],
  ['usr_admin_dev', 'admin', 'active', 'Dev Admin', 'admin_dev', '+919000000005'],
  ['usr_rider_pending', 'delivery', 'pending', 'Pending Rider', 'rider_pending', '+919000000006'],
];

export async function accountStatements(password) {
  const statements = [];
  for (const a of ACCOUNTS) {
    statements.push(['insert into app.users (id, role, status, full_name, username, phone, password_hash, phone_verified) values ($1, $2, $3, $4, $5, $6, $7, true) on conflict do nothing', [...a, await hashPassword(password)]]);
  }
  statements.push(
    ["update app.stores set owner_id = 'usr_shop_dev' where id = 2 and name like '%(dev sample)' and owner_id is null", []],
    ["insert into app.partners (user_id, vehicle_type, vehicle_number) values ('usr_rider_dev', 'scooter', 'TS09AB1234'), ('usr_rider_pending', 'scooter', 'TS09XY4321') on conflict do nothing", []],
    ["insert into app.partner_applications (id, user_id, vehicle_type, vehicle_number, submitted_at) values ('app_seed_partner', 'usr_rider_pending', 'scooter', 'TS09XY4321', now() - interval '5 hours') on conflict do nothing", []],
    [
      `insert into app.store_applications (id, reference, status, user_id, applicant_name, applicant_phone, store, submitted_at) values ('app_seed_store', 'AMS-SAMPLE', 'pending', 'usr_shop_pending', 'Pending Shopkeeper', '+919000000003',
        '{"name":"Corner Kirana (dev sample)","category":"grocery","address":"7-1-21, Ameerpet X Roads, Hyderabad 500016","latitude":17.4372,"longitude":78.4462}', now() - interval '3 hours') on conflict do nothing`,
      [],
    ]
  );
  return statements;
}

export async function seedAccounts(q, password) {
  for (const [sql, values] of await accountStatements(password)) await q(sql, values);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const password = process.argv[2] || process.env.SAMPLE_PASSWORD;
  if (!password || password.length < 12) throw new Error('Give a password of at least 12 characters.');
  for (const [sql, values] of await accountStatements(password)) console.log(`${sql.replace(/\$(\d)/g, (_, n) => `'${values[n - 1]}'`)};`);
}

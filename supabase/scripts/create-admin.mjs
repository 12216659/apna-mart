// npm run create-admin            – asks for the details in your terminal and adds one administrator.
// npm run create-admin -- --reset – sets a new password for an existing one and signs them out everywhere.
// Only a salted hash of the password leaves this computer.
import { createInterface } from 'node:readline';
import { USERNAME_RE, hashPassword } from '../functions/api/lib.js';
import { runSql } from './cli.mjs';

const RESET = process.argv.includes('--reset');
if (RESET) {
  console.log('Administrators:');
  runSql("select username from app.users where role = 'admin' order by username;");
}

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const ask = (label, { hidden = false } = {}) =>
  new Promise((resolve) => {
    rl.question(label, (answer) => {
      rl._writeToOutput = write;
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
    if (hidden) rl._writeToOutput = () => {};
  });
const write = rl._writeToOutput;
/** Asks again until `check` returns a value; it returns null for an answer that can't be used. */
async function until(label, problem, check, options) {
  for (;;) {
    const value = check(await ask(label, options));
    if (value) return value;
    console.error(`  ${problem}`);
  }
}

const name = RESET ? null : await until('Full name: ', 'Enter a name.', (v) => (v.length >= 2 ? v : null));
const username = await until('Username (lowercase letters, numbers, _): ', 'Use 3–20 lowercase letters, numbers or _ (start with a letter).', (v) => (USERNAME_RE.test(v.toLowerCase()) ? v.toLowerCase() : null));
const digits = RESET ? null : await until('Mobile number (10 digits): ', 'Enter a valid Indian mobile number.', (v) => /[6-9]\d{9}$/.exec(v.replace(/\D/g, ''))?.[0]);
let password;
for (;;) {
  password = await until('Password (at least 12 characters, nothing shows while you type): ', 'Too short: use at least 12 characters.', (v) => (v.length >= 12 ? v : null), { hidden: true });
  if ((await ask('Password again: ', { hidden: true })) === password) break;
  console.error('  The passwords do not match. Type both again.');
}
rl.close();

const q = (text) => `'${String(text).replaceAll("'", "''")}'`;
const hash = q(await hashPassword(password));
if (RESET) {
  runSql(`do $reset$
declare target text;
begin
  update app.users set password_hash = ${hash}, must_change_password = false, temp_password_expires_at = null, failed_logins = 0, locked_until = null
    where role = 'admin' and username = ${q(username)} returning id into target;
  if target is null then raise exception 'There is no administrator with this username.'; end if;
  delete from app.sessions where user_id = target;
end $reset$;`);
  console.log(`\nNew password saved for ${username}.`);
} else {
  const id = `usr_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
  runSql(`insert into app.users (id, role, status, full_name, username, phone, phone_verified, password_hash)
values (${q(id)}, 'admin', 'active', ${q(name)}, ${q(username)}, ${q(`+91${digits}`)}, true, ${hash});`);
  console.log(`\nAdministrator ${username} created.`);
}

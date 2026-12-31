// node scripts/test-whatsapp.mjs <phone number ID> [template] [language]
// Sends one real login code on WhatsApp and checks it with the app's own API, on a temporary database in memory.
// The access token is typed here, never shown or saved. Nothing on the live project is touched.
import { createBackend } from '../dev/backend.mjs';
import { whatsappFromEnv } from '../functions/api/whatsapp.js';
import { prompts } from './prompts.mjs';

const [numberId, template = 'login_code', language = 'en'] = process.argv.slice(2);
if (!/^\d+$/.test(numberId || '')) {
  console.error('Usage: node scripts/test-whatsapp.mjs <phone number ID> [template] [language]');
  process.exit(1);
}

const { until, close } = prompts();
const token = await until('Access token (paste it, nothing shows): ', 'That is not a token.', (v) => (/^\S{20,}$/.test(v) ? v : null), { hidden: true });
const digits = await until('Your WhatsApp number (10 digits): ', 'Enter a valid Indian mobile number.', (v) => /^(?:\+?91)?([6-9]\d{9})$/.exec(v.replace(/[\s-]/g, ''))?.[1]);

const settings = { WHATSAPP_PHONE_NUMBER_ID: numberId, WHATSAPP_ACCESS_TOKEN: token, WHATSAPP_TEMPLATE_NAME: template, WHATSAPP_TEMPLATE_LANGUAGE: language };
console.log('Sending the code…');
const backend = await createBackend({ devSwitches: false, checkCodes: true, seed: false, sms: whatsappFromEnv((name) => settings[name]), log: (text) => console.log(`  ${text}`) });
const post = async (path, body) => (await backend.handle({ method: 'POST', path, query: {}, headers: {}, rawBody: JSON.stringify(body) })).body;

const phone = `+91${digits}`;
const asked = await post('/auth/otp/request', { phone, purpose: 'register' });
let ok = false;
if (asked.error) console.error(`Not sent: ${asked.error.message}`);
else {
  console.log('Meta accepted the message. It should reach your WhatsApp within a minute.');
  const code = await until('Code from WhatsApp: ', 'Enter the 6 digits.', (v) => (/^\d{6}$/.test(v) ? v : null));
  const done = await post('/auth/register', { verificationId: asked.data.verificationId, code, fullName: 'Whatsapp Test', username: 'whatsapp_test', phone, acceptedTerms: true });
  ok = !done.error;
  console.log(ok ? 'It works: the code from WhatsApp was accepted.' : `Not accepted: ${done.error.message}`);
}
close();
await backend.close();
process.exitCode = ok ? 0 : 1; // not exit(): an open connection to Meta would make Node print an error on Windows

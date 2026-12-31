// Login codes on WhatsApp (whatsapp.js). Meta is always a stand-in here: no test sends a real message.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { whatsappFromEnv } from '../functions/api/whatsapp.js';
import { start } from './helpers.mjs';

const PHONE = '+919812345679';
const SETTINGS = { WHATSAPP_PHONE_NUMBER_ID: '1234567', WHATSAPP_ACCESS_TOKEN: 'test-token', WHATSAPP_TEMPLATE_NAME: 'login_code' };
const sent = [];
let answer;
let api;
const request = async (url, options) => {
  sent.push({ url, options, body: JSON.parse(options.body) });
  if (answer instanceof Error) throw answer;
  return new Response(JSON.stringify(answer.body), { status: answer.status });
};
const sender = whatsappFromEnv((name) => SETTINGS[name], { request });
const ask = (to = api, phone = PHONE, purpose = 'register') => to.call('POST', '/auth/otp/request', { body: { phone, purpose } });

before(async () => {
  api = await start({ devSwitches: false, sms: sender });
});
beforeEach(() => {
  sent.length = 0;
  answer = { status: 200, body: { messaging_product: 'whatsapp', messages: [{ id: 'wamid.1' }] } };
});
after(() => api.close());

test('nothing is sent until the number, the token and the template are set', () => {
  for (const missing of Object.keys(SETTINGS)) assert.equal(whatsappFromEnv((name) => (name === missing ? '' : SETTINGS[name])), null);
});

test('a refused or unreachable WhatsApp is reported, and the user can try again at once', async () => {
  const refused = (status, code, message) => ({ status, body: { error: { code, message } } });
  for (const problem of [refused(401, 190, 'Access token expired'), refused(400, 131030, 'Not allowed: 919812345679'), { status: 200, body: {} }, new Error('timeout')]) {
    answer = problem;
    const r = await ask();
    assert.deepEqual([r.status, r.error.code], [502, 'SMS_FAILED']);
  }
  assert.equal((await api.db.q('select 1 from app.verifications where phone = $1', [PHONE])).length, 0);
  const log = api.logs.join('\n');
  assert.match(log, /\(190\): Access token expired/);
  for (const secret of ['test-token', '919812345679', ...sent.map((s) => s.body.template.components[0].parameters[0].text)]) assert.ok(!log.includes(secret));
});

test('the code on WhatsApp is the one the API accepts', async () => {
  const r = await ask();
  assert.equal(r.status, 200, JSON.stringify(r.error));
  assert.equal(r.data.channel, 'whatsapp');
  assert.equal(sent.length, 1);
  const { url, options, body } = sent[0];
  assert.equal(url, 'https://graph.facebook.com/v27.0/1234567/messages');
  assert.equal(options.headers.Authorization, 'Bearer test-token');
  assert.deepEqual([body.to, body.type, body.template.name, body.template.language.code], ['919812345679', 'template', 'login_code', 'en_US']);
  const [text, button] = body.template.components;
  const code = text.parameters[0].text;
  assert.match(code, /^\d{6}$/);
  assert.deepEqual([button.type, button.sub_type, button.index, button.parameters[0].text], ['button', 'url', '0', code]);
  assert.ok(!JSON.stringify(r.data).includes(code)); // never in the answer to the app

  const signUp = (value) => api.call('POST', '/auth/register', { body: { verificationId: r.data.verificationId, code: value, fullName: 'Whats Tester', username: 'whats_tester', phone: PHONE, acceptedTerms: true } });
  assert.equal((await signUp(code === '111111' ? '222222' : '111111')).error.code, 'OTP_INVALID');
  const done = await signUp(code);
  assert.ok(done.status < 300, JSON.stringify(done.error));
});

test('while codes are not checked only admins are sent one, and the answer does not show who is an admin', async () => {
  const open = await start({ checkCodes: false, devSwitches: false, sms: sender });
  try {
    const customer = await ask(open);
    const admin = await ask(open, '+919000000005', 'phone_login');
    assert.deepEqual(sent.map((s) => s.body.to), ['919000000005']);
    assert.deepEqual([customer.data.channel, admin.data.channel], [null, null]);
  } finally {
    await open.close();
  }
});

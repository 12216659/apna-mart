// Login codes by SMS (msg91.js). MSG91 is always a stand-in here: no test sends a real message.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';

import { msg91 } from '../functions/api/msg91.js';
import { start } from './helpers.mjs';

const PHONE = '+919812345678';
const sent = [];
let answer;
let api;
const request = async (url, options) => {
  sent.push({ url: new URL(url), options });
  if (answer instanceof Error) throw answer;
  return new Response(JSON.stringify(answer.body), { status: answer.status });
};
const ask = () => api.call('POST', '/auth/otp/request', { body: { phone: PHONE, purpose: 'register' } });

before(async () => {
  api = await start({ devSwitches: false, sms: msg91('test-key', 'test-template', { request }) });
});
beforeEach(() => {
  sent.length = 0;
  answer = { status: 200, body: { type: 'success', request_id: 'r1' } };
});
after(() => api.close());

test('nothing is sent until both the key and the template are set', () => {
  assert.equal(msg91('', 'template'), null);
  assert.equal(msg91('key', undefined), null);
});

test('a refused or unreachable gateway is reported, and the user can try again at once', async () => {
  for (const problem of [{ status: 200, body: { type: 'error', message: 'Template ID missing' } }, { status: 401, body: { type: 'error', message: 'Unauthorized' } }, new Error('timeout')]) {
    answer = problem;
    const r = await ask();
    assert.deepEqual([r.status, r.error.code], [502, 'SMS_FAILED']);
  }
  assert.equal((await api.db.q('select 1 from app.verifications where phone = $1', [PHONE])).length, 0);
  const log = api.logs.join('\n');
  assert.match(log, /Template ID missing/);
  for (const secret of ['test-key', PHONE, ...sent.map((s) => s.url.searchParams.get('otp'))]) assert.ok(!log.includes(secret));
});

test('the texted code is the one the API accepts; the key is not in the address', async () => {
  const r = await ask();
  assert.equal(r.status, 200, JSON.stringify(r.error));
  assert.equal(sent.length, 1);
  const { url, options } = sent[0];
  const code = url.searchParams.get('otp');
  assert.deepEqual([url.origin + url.pathname, url.searchParams.get('mobile'), url.searchParams.get('template_id'), url.searchParams.get('otp_expiry')], ['https://control.msg91.com/api/v5/otp', '919812345678', 'test-template', '5']);
  assert.match(code, /^\d{6}$/);
  assert.equal(options.headers.authkey, 'test-key');
  assert.ok(!url.href.includes('test-key'));
  assert.ok(!JSON.stringify(r.data).includes(code)); // never in the answer to the app
  const done = await api.call('POST', '/auth/register', { body: { verificationId: r.data.verificationId, code, fullName: 'Sms Tester', username: 'sms_tester', phone: PHONE, acceptedTerms: true } });
  assert.ok(done.status < 300, JSON.stringify(done.error));
});

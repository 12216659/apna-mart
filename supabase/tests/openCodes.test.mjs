// While phone codes are not checked (the default for now): any 6 digits pass, except for admin accounts.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { start } from './helpers.mjs';

const texted = [];
let api;
before(async () => {
  api = await start({ checkCodes: undefined, sms: async (phone, code) => texted.push({ phone, code }) }); // undefined → the default
});
after(() => api.close());

const post = (path, body) => api.call('POST', path, { body });
const ask = async (phone, purpose) => (await post('/auth/otp/request', { phone, purpose })).data.verificationId;
const otherCode = () => (api.lastCode() === '111111' ? '222222' : '111111');

test('any 6 digits create an account and log in; nothing is texted', async () => {
  const phone = '+919812345670';
  const signUp = { verificationId: await ask(phone, 'register'), code: otherCode(), fullName: 'Any Code', username: 'any_code', phone, acceptedTerms: true };
  assert.equal((await post('/auth/register', signUp)).status, 201);

  const verificationId = await ask(phone, 'phone_login');
  for (const code of ['', '123', 'abcdef']) assert.equal((await post('/auth/otp/verify', { verificationId, code })).error.code, 'OTP_INVALID');
  const done = await post('/auth/otp/verify', { verificationId, code: otherCode() });
  assert.equal(done.data.user.username, 'any_code');
  assert.equal(texted.length, 0);
});

test('an admin account still needs the real code, for login and for a password reset', async () => {
  const phone = '+919000000005';
  const reset = (await post('/auth/password/forgot', { phone })).data.verificationId;
  assert.equal((await post('/auth/otp/verify', { verificationId: reset, code: otherCode() })).error.code, 'OTP_INVALID');
  const login = await ask(phone, 'phone_login');
  assert.equal((await post('/auth/otp/verify', { verificationId: login, code: otherCode() })).error.code, 'OTP_INVALID');
  assert.deepEqual(texted.map((t) => t.phone), [phone, phone]);
  assert.equal((await post('/auth/otp/verify', { verificationId: login, code: texted[1].code })).data.user.role, 'admin');
});

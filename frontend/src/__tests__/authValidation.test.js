import { loginSchema, signupSchema, resetSchema } from '../validation/authSchemas';
import { normaliseIdentifier, sanitizePhoneInput, toE164 } from '../utils/phone';

const firstError = (schema, data) => {
  const r = schema.safeParse(data);
  return r.success ? null : r.error.issues[0];
};

const valid = { fullName: 'Ravi Kumar', username: 'ravi_k', phone: '98765 43210', password: 'secret12', confirmPassword: 'secret12' };

describe('phone helpers', () => {
  it('sanitises common Indian formats', () => {
    expect(sanitizePhoneInput('+91 98765-43210')).toBe('9876543210');
    expect(sanitizePhoneInput('09876543210')).toBe('9876543210');
    expect(toE164('98765 43210')).toBe('+919876543210');
  });
  it('turns phone-like identifiers into E.164 and lowercases usernames', () => {
    expect(normaliseIdentifier(' 98765 43210 ')).toBe('+919876543210');
    expect(normaliseIdentifier('Ravi_K')).toBe('ravi_k');
    expect(normaliseIdentifier('12345')).toBe('12345');
  });
});

describe('signupSchema', () => {
  it('accepts a valid form and normalises username + phone', () => {
    const r = signupSchema.parse({ ...valid, username: 'Ravi_K' });
    expect(r.username).toBe('ravi_k');
    expect(r.phone).toBe('9876543210');
  });
  it.each([
    [{ fullName: 'R' }, 'fullName', 'validation.nameMin'],
    [{ username: '1ravi' }, 'username', 'validation.usernameFormat'],
    [{ username: 'ra' }, 'username', 'validation.usernameMin'],
    [{ phone: '12345' }, 'phone', 'validation.phoneInvalid'],
    [{ phone: '5876543210' }, 'phone', 'validation.phoneInvalid'],
    [{ password: 'short1', confirmPassword: 'short1' }, 'password', 'validation.passwordMin'],
    [{ password: 'onlyletters', confirmPassword: 'onlyletters' }, 'password', 'validation.passwordDigit'],
    [{ confirmPassword: 'different1' }, 'confirmPassword', 'validation.passwordMismatch'],
  ])('rejects %o', (patch, path, message) => {
    const issue = firstError(signupSchema, { ...valid, ...patch });
    expect(issue.path).toEqual([path]);
    expect(issue.message).toBe(message);
  });
});

describe('login / reset schemas', () => {
  it('requires both login fields', () => {
    expect(firstError(loginSchema, { identifier: ' ', password: 'x' }).message).toBe('validation.identifierRequired');
    expect(firstError(loginSchema, { identifier: 'ravi', password: '' }).message).toBe('validation.passwordRequired');
  });
  it('requires matching strong reset passwords', () => {
    expect(resetSchema.safeParse({ newPassword: 'newpass12', confirmPassword: 'newpass12' }).success).toBe(true);
    expect(firstError(resetSchema, { newPassword: 'newpass12', confirmPassword: 'nope' }).message).toBe('validation.passwordMismatch');
  });
});

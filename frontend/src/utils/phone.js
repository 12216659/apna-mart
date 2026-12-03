// Indian mobile helpers (display/input only – the backend validates).

/** Keeps digits, drops a leading +91 / 91 / 0, max 10 digits. */
export function sanitizePhoneInput(text = '') {
  let d = String(text).replace(/\D/g, '');
  if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
  if (d.length > 10 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
}

export const isValidIndianMobile = (digits) => /^[6-9]\d{9}$/.test(digits || '');

export const toE164 = (digits) => `+91${sanitizePhoneInput(digits)}`;

/** "Ravi" or "9876543210" → identifier sent to /auth/login (phones become E.164). */
export function normaliseIdentifier(text = '') {
  const trimmed = String(text).trim();
  const digits = sanitizePhoneInput(trimmed);
  if (/^[+\d\s-]+$/.test(trimmed) && isValidIndianMobile(digits)) return toE164(digits);
  return trimmed.toLowerCase();
}

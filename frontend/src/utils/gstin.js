// Indian GSTIN (15 characters): 2-digit state code, 10-character PAN, entity number (1–9 or A–Z),
// the letter Z, and a check character computed from the first 14. The backend applies the same rule.
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// State codes 01–38, 97 (other territory) and 99 (centre jurisdiction).
export const GSTIN_FORMAT = /^(0[1-9]|[12]\d|3[0-8]|97|99)[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The check character for the first 14 characters. */
export function gstinCheckChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** 'format' | 'check' | null (valid). Expects upper case. */
export function gstinProblem(value) {
  if (!GSTIN_FORMAT.test(value)) return 'format';
  return gstinCheckChar(value) === value[14] ? null : 'check';
}

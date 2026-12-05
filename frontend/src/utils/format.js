// Pure display formatters. They format values the backend returned; they never compute prices.

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatCurrency(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '';
  return inr.format(Number(amount));
}

export function formatDistance(metres) {
  if (metres === null || metres === undefined || Number.isNaN(Number(metres))) return '';
  const m = Number(metres);
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

/** A store service range: 100 m … 750 m, 1 km, 2 km (whole km without a decimal). */
export function formatRange(metres) {
  const m = Number(metres);
  if (!Number.isFinite(m)) return '';
  return m < 1000 ? `${m} m` : `${Number((m / 1000).toFixed(1))} km`;
}

const LOCALE = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' };

export function formatDate(value, lang = 'en', opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(LOCALE[lang] || 'en-IN', opts).format(d);
}

export function formatDateTime(value, lang = 'en') {
  return formatDate(value, lang, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Display-only discount derived from the backend's price and MRP (e.g. 12 → "12% OFF"). */
export function discountPercent(price, mrp) {
  const p = Number(price);
  const m = Number(mrp);
  if (!Number.isFinite(p) || !Number.isFinite(m) || m <= 0 || p >= m) return 0;
  return Math.floor(((m - p) / m) * 100);
}

/** Time of day, e.g. "4:21 pm" (tracking "updated at"). */
export function formatTime(value, lang = 'en') {
  return formatDate(value, lang, { hour: 'numeric', minute: '2-digit' });
}

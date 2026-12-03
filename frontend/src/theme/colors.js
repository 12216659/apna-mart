// Apna Mart visual identity v2 ("Fresh Kirana", docs/DESIGN_SYSTEM.md §2).
// Deep teal brand + marigold highlights on cool neutrals. Components must use these tokens,
// never raw hex. Token NAMES are stable so every screen picks up the new identity.
const colors = Object.freeze({
  primary: '#0F766E', // deep teal – brand, primary actions, selected states
  primaryDark: '#115E59', // pressed states, text on tint
  primaryTint: '#E6F4F1', // selected chips, success fills, price pills
  primarySoft: '#CCEAE4', // borders on tinted surfaces
  accent: '#F5A524', // marigold – savings, highlights, badges
  accentTint: '#FFF4DC',
  accentText: '#8A5300', // readable text on accentTint (4.5:1)
  background: '#F5F6F8',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F2F5',
  textPrimary: '#111827',
  textSecondary: '#4B5563', // 7:1 on white
  textMuted: '#6B7280', // 4.8:1 – hints, captions
  textOnPrimary: '#FFFFFF',
  border: '#E5E7EB',
  borderStrong: '#D1D5DB',
  danger: '#DC2626',
  dangerTint: '#FDECEC',
  success: '#0F766E',
  info: '#2563EB',
  infoTint: '#E8F0FE',
  dark: '#0B1F1E', // ink – dark pills, overlays on images
  overlay: 'rgba(11, 31, 30, 0.5)',
  onPrimarySubtle: 'rgba(255, 255, 255, 0.16)', // chips/controls sitting on teal
  onPrimaryMuted: 'rgba(255, 255, 255, 0.78)', // secondary text on teal
  headerTop: '#0F766E', // gradient for the customer header
  headerBottom: '#134E4A',
  skeleton: '#E9ECEF',
  // Soft, food-friendly backdrops for product/category images.
  pastel: ['#E7F5EF', '#FDEFE4', '#FFF6D9', '#FBE9EC', '#E6F0FB', '#EFEAF9'],
});

// Deterministic pastel per id so a card keeps its colour across renders.
export function pastelFor(id) {
  const s = String(id ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return colors.pastel[h % colors.pastel.length];
}

export default colors;

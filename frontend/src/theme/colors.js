// SamiBaz visual identity v3 ("Apni Dukaan", docs/DESIGN_SYSTEM.md §2): official brand palette –
// green for brand/actions, orange only for discounts, offers and promotions, white cards on a soft
// green-grey background. Components must use these tokens, never raw hex. Token NAMES are stable so
// every screen picks up the identity.
const colors = Object.freeze({
  primary: '#159447', // Primary Green – brand, primary actions, selected states
  primaryDark: '#107438', // Dark Green – pressed states, headers, text on tint
  primaryTint: '#E7F5EC', // selected chips, success fills, price pills
  primarySoft: '#C6E7D2', // borders on tinted surfaces
  accent: '#F5A623', // Accent Orange – discounts, offers, promotions
  accentDark: '#E0901A', // pressed state
  accentTint: '#FFF3DE',
  accentText: '#8A5300', // readable text on accentTint (4.5:1)
  background: '#F5F7F5',
  surface: '#FFFFFF', // cards
  surfaceMuted: '#EEF2EE',
  textPrimary: '#202820',
  textSecondary: '#5B635B', // body copy that needs more contrast than the brand grey
  textMuted: '#727B72', // Secondary Text – hints, captions (4.6:1 on white)
  textOnPrimary: '#FFFFFF',
  border: '#E3E8E3',
  borderStrong: '#CDD5CD',
  danger: '#DC2626',
  dangerDark: '#B91C1C', // pressed state
  dangerTint: '#FDECEC',
  success: '#159447',
  info: '#107438', // v3: info uses the brand dark green (no unrelated blue)
  infoTint: '#E7F4EC',
  dark: '#14201A', // ink – dark pills, overlays on images
  overlay: 'rgba(20, 32, 26, 0.5)',
  onPrimarySubtle: 'rgba(255, 255, 255, 0.18)', // chips/controls sitting on green
  onPrimaryMuted: 'rgba(255, 255, 255, 0.82)', // secondary text on green
  coverScrim: 'rgba(16, 116, 56, 0.42)', // dark-green wash over store cover photos (keeps white icons legible)
  glass: 'rgba(255, 255, 255, 0.72)', // frosted panels over the green header / imagery
  glassBorder: 'rgba(255, 255, 255, 0.55)',
  headerTop: '#107438', // every green header, dark green
  brandDot: '#FFD60A', // yellow dot on the \"i\" of the brand name
  headerBottom: '#107438',
  dealBand: '#FFF6E6', // warm band behind the deals rail (orange = offers)
  imageWell: '#F3F6F3', // neutral backdrop behind product photos
  watermark: '#C9D2C9', // the big faded tagline at the end of Home
  skeleton: '#E6EBE6',
  // Soft, food-friendly backdrops for category tiles and themed bands.
  pastel: ['#E5F4EA', '#FDEEDD', '#FFF5D6', '#FBE7EA', '#E3EEFA', '#EEE8F8'],
});

// Deterministic pastel per id so a card keeps its colour across renders.
export function pastelFor(id) {
  const s = String(id ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return colors.pastel[h % colors.pastel.length];
}

export default colors;

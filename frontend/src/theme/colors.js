// Brand palette (docs/DESIGN_SYSTEM.md §2). Components must use these tokens, never raw hex.
const colors = Object.freeze({
  primary: '#159447',
  primaryDark: '#107438',
  primaryTint: '#E6F4EC',
  accent: '#F5A623',
  accentTint: '#FFF3DC',
  background: '#F5F7F5',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F3F1',
  textPrimary: '#202820',
  textSecondary: '#5F685F', // darkened from brand #727B72 for 4.5:1 on white/background (see textMuted)
  textMuted: '#727B72', // brand secondary – use for large text (>=18pt) or non-essential hints only
  textOnPrimary: '#FFFFFF',
  border: '#E3E7E3',
  danger: '#D64545',
  dangerTint: '#FCE8E8',
  success: '#159447',
  info: '#2F80ED',
  infoTint: '#E5EFFD',
  dark: '#1E1F1E',
  overlay: 'rgba(20, 28, 20, 0.45)',
  onPrimarySubtle: 'rgba(255, 255, 255, 0.16)', // chips/controls sitting on green
  skeleton: '#E7EBE7',
  pastel: ['#DFF5E1', '#FDE3D6', '#FFF2C9', '#FCE1E4', '#DDEBFA', '#ECE3FA'],
});

// Deterministic pastel per id so a card keeps its colour across renders.
export function pastelFor(id) {
  const s = String(id ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return colors.pastel[h % colors.pastel.length];
}

export default colors;

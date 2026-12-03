// Plus Jakarta Sans for Latin script (identity v2); Noto Sans Telugu / Devanagari when the UI
// language needs them (Plus Jakarta Sans has no Indic glyphs).


const FAMILIES = {
  en: { regular: 'PlusJakartaSans_400Regular', medium: 'PlusJakartaSans_500Medium', semibold: 'PlusJakartaSans_600SemiBold', bold: 'PlusJakartaSans_700Bold', extrabold: 'PlusJakartaSans_800ExtraBold' },
  te: { regular: 'NotoSansTelugu_400Regular', medium: 'NotoSansTelugu_500Medium', semibold: 'NotoSansTelugu_600SemiBold', bold: 'NotoSansTelugu_700Bold', extrabold: 'NotoSansTelugu_700Bold' },
  hi: { regular: 'NotoSansDevanagari_400Regular', medium: 'NotoSansDevanagari_500Medium', semibold: 'NotoSansDevanagari_600SemiBold', bold: 'NotoSansDevanagari_700Bold', extrabold: 'NotoSansDevanagari_700Bold' },
};

export function fontFamilyFor(weight = 'regular', lang = 'en') {
  return (FAMILIES[lang] || FAMILIES.en)[weight] || FAMILIES.en.regular;
}

// Indic scripts need extra line height for matras/ascenders.
export function lineHeightFor(variant, lang = 'en') {
  const base = variants[variant]?.lineHeight ?? 20;
  return lang === 'en' ? base : Math.round(base * 1.2);
}

// Quick-commerce scale: compact body, strong headings, tabular-feeling prices.
export const variants = Object.freeze({
  display: { fontSize: 26, lineHeight: 32, weight: 'extrabold', letterSpacing: -0.4 },
  displayLight: { fontSize: 26, lineHeight: 32, weight: 'medium', letterSpacing: -0.4 },
  h1: { fontSize: 22, lineHeight: 28, weight: 'extrabold', letterSpacing: -0.3 },
  h2: { fontSize: 18, lineHeight: 24, weight: 'bold', letterSpacing: -0.2 },
  h3: { fontSize: 15, lineHeight: 21, weight: 'bold' },
  body: { fontSize: 14, lineHeight: 20, weight: 'regular' },
  bodyMedium: { fontSize: 14, lineHeight: 20, weight: 'semibold' },
  bodySm: { fontSize: 13, lineHeight: 18, weight: 'regular' },
  caption: { fontSize: 12, lineHeight: 16, weight: 'medium' },
  label: { fontSize: 12, lineHeight: 16, weight: 'bold' },
  micro: { fontSize: 10, lineHeight: 13, weight: 'bold', letterSpacing: 0.2 },
  button: { fontSize: 15, lineHeight: 20, weight: 'bold' },
  price: { fontSize: 15, lineHeight: 20, weight: 'extrabold' },
});

export const MAX_FONT_SCALE = 1.4;

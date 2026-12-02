// Urbanist for Latin script; Noto Sans Telugu / Devanagari when the UI language needs them
// (Urbanist has no Indic glyphs).


const FAMILIES = {
  en: { regular: 'Urbanist_400Regular', medium: 'Urbanist_500Medium', semibold: 'Urbanist_600SemiBold', bold: 'Urbanist_700Bold' },
  te: { regular: 'NotoSansTelugu_400Regular', medium: 'NotoSansTelugu_500Medium', semibold: 'NotoSansTelugu_600SemiBold', bold: 'NotoSansTelugu_700Bold' },
  hi: { regular: 'NotoSansDevanagari_400Regular', medium: 'NotoSansDevanagari_500Medium', semibold: 'NotoSansDevanagari_600SemiBold', bold: 'NotoSansDevanagari_700Bold' },
};

export function fontFamilyFor(weight = 'regular', lang = 'en') {
  return (FAMILIES[lang] || FAMILIES.en)[weight] || FAMILIES.en.regular;
}

// Indic scripts need extra line height for matras/ascenders.
export function lineHeightFor(variant, lang = 'en') {
  const base = variants[variant]?.lineHeight ?? 20;
  return lang === 'en' ? base : Math.round(base * 1.2);
}

export const variants = Object.freeze({
  display: { fontSize: 28, lineHeight: 34, weight: 'bold' },
  displayLight: { fontSize: 28, lineHeight: 34, weight: 'regular' },
  h1: { fontSize: 22, lineHeight: 28, weight: 'bold' },
  h2: { fontSize: 18, lineHeight: 24, weight: 'semibold' },
  h3: { fontSize: 16, lineHeight: 22, weight: 'semibold' },
  body: { fontSize: 14, lineHeight: 20, weight: 'regular' },
  bodyMedium: { fontSize: 14, lineHeight: 20, weight: 'medium' },
  bodySm: { fontSize: 13, lineHeight: 18, weight: 'regular' },
  caption: { fontSize: 12, lineHeight: 16, weight: 'regular' },
  label: { fontSize: 12, lineHeight: 16, weight: 'semibold' },
  micro: { fontSize: 10, lineHeight: 14, weight: 'semibold' },
  button: { fontSize: 15, lineHeight: 20, weight: 'semibold' },
});

export const MAX_FONT_SCALE = 1.4;

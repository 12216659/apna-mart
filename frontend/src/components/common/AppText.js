import { Text } from 'react-native';

import { useLanguage } from '../../context/LanguageContext';
import { colors, variants, fontFamilyFor, lineHeightFor, MAX_FONT_SCALE } from '../../theme';

/**
 * The only Text used in the app: picks the right font for the active language
 * (Plus Jakarta Sans / Noto Telugu / Noto Devanagari) and applies the type scale.
 * Tight letter-spacing is applied to Latin only (it hurts Indic matras).
 */
export default function AppText({ variant = 'body', weight, color = colors.textPrimary, align, style, children, ...rest }) {
  const { lang } = useLanguage();
  const v = variants[variant] || variants.body;
  return (
    <Text
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      style={[
        {
          fontFamily: fontFamilyFor(weight || v.weight, lang),
          fontSize: v.fontSize,
          lineHeight: lineHeightFor(variant, lang),
          color,
          textAlign: align,
          letterSpacing: lang === 'en' ? v.letterSpacing : undefined,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}

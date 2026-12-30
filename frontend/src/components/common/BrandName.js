import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, fontFamilyFor, MAX_FONT_SCALE, variants } from '../../theme';

// Measured from Plus Jakarta Sans: with this line height the text box is exactly ascender + descender,
// so the dot can be placed in % of the dotless "ı" and stays right at every size and font scale.
const LINE_HEIGHT = 1.26;

/** The brand name with a yellow dot on its first "i". The same Latin font in every app language. */
export default function BrandName({ variant = 'h2', weight = 'extrabold', color = colors.textOnPrimary, letterSpacing = 1, style }) {
  const { t } = useTranslation();
  const name = t('app.name');
  const at = name.indexOf('i');
  const { fontSize } = variants[variant];
  const text = { fontFamily: fontFamilyFor(weight), fontSize, lineHeight: fontSize * LINE_HEIGHT, color };
  const part = (value, spacing) => (
    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[text, { letterSpacing: spacing }]}>
      {value}
    </Text>
  );
  return (
    <View style={[styles.row, style]} accessible accessibilityRole="text" accessibilityLabel={name}>
      {at < 0 ? (
        part(name, letterSpacing)
      ) : (
        <>
          {part(name.slice(0, at), letterSpacing)}
          <View style={{ marginRight: letterSpacing }}>
            {part('ı', 0)}
            <View style={styles.dot} />
          </View>
          {part(name.slice(at + 1), letterSpacing)}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { position: 'absolute', top: '23%', left: '18.5%', height: '11.7%', aspectRatio: 1, borderRadius: 99, backgroundColor: colors.brandDot },
});

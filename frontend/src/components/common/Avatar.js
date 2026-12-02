import { StyleSheet, View } from 'react-native';

import AppText from './AppText';
import ImageWithFallback from './ImageWithFallback';
import { colors } from '../../theme';

function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

/** Circular image (store logo / profile) or initials when there is no image. */
export default function Avatar({ uri, name, size = 52, background = colors.primaryTint }) {
  const box = { width: size, height: size, borderRadius: size / 2, backgroundColor: background };
  if (uri) {
    return <ImageWithFallback uri={uri} style={[box, styles.clip]} contentFit="cover" accessibilityLabel={name} fallbackIcon="storefront-outline" />;
  }
  return (
    <View style={[box, styles.center]} accessibilityLabel={name}>
      <AppText variant={size > 48 ? 'h2' : 'label'} color={colors.primaryDark}>
        {initials(name)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
});

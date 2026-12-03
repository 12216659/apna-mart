import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../../theme';

/** expo-image with caching + a neutral icon placeholder when the URL is missing or fails. */
export default function ImageWithFallback({ uri, style, contentFit = 'contain', fallbackIcon = 'image-outline', iconColor = colors.textMuted, iconSize = 24, accessibilityLabel }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={[styles.fallback, style]} accessibilityLabel={accessibilityLabel}>
        <Ionicons name={fallbackIcon} size={iconSize} color={iconColor} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={style}
      contentFit={contentFit}
      transition={150}
      cachePolicy="memory-disk"
      onError={() => setFailed(true)}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
});

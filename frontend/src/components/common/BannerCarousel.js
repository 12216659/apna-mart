import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from './AppText';
import ImageWithFallback from './ImageWithFallback';
import { colors, radius, spacing } from '../../theme';

const TONES = {
  green: { bg: colors.primaryDark, fg: colors.textOnPrimary, icon: 'leaf' },
  orange: { bg: colors.accent, fg: colors.textPrimary, icon: 'pricetag' },
};

/**
 * Promo banners from the backend (reference: horizontal banner with the next one peeking).
 * Text from the backend on the left; the banner illustration (imageUrl) on the right.
 */
export default function BannerCarousel({ banners = [], onPress }) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width - spacing.screen * 2 - 36, 520);
  if (!banners.length) return null;
  return (
    <FlatList
      horizontal
      data={banners}
      keyExtractor={(b) => b.id}
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardWidth + spacing.md}
      decelerationRate="fast"
      contentContainerStyle={styles.list}
      renderItem={({ item }) => {
        const tone = TONES[item.tone] || TONES.green;
        return (
          <Pressable
            onPress={() => onPress?.(item)}
            accessibilityRole="button"
            accessibilityLabel={[item.title, item.subtitle].filter(Boolean).join('. ')}
            style={({ pressed }) => [styles.card, { width: cardWidth, backgroundColor: tone.bg, opacity: pressed ? 0.9 : 1 }]}
          >
            <View style={styles.text}>
              <AppText variant="h2" color={tone.fg} numberOfLines={2}>
                {item.title}
              </AppText>
              {item.subtitle ? (
                <AppText variant="bodySm" color={tone.fg} numberOfLines={2} style={styles.sub}>
                  {item.subtitle}
                </AppText>
              ) : null}
            </View>
            {item.imageUrl ? (
              <ImageWithFallback uri={item.imageUrl} style={styles.art} fallbackIcon={tone.icon} iconColor={tone.fg} />
            ) : (
              <View style={styles.iconCircle}>
                <Ionicons name={tone.icon} size={40} color={tone.fg} />
              </View>
            )}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md, paddingRight: spacing.screen },
  card: { height: 128, borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', padding: spacing.lg, overflow: 'hidden' },
  text: { flex: 1 },
  sub: { marginTop: spacing.xs, opacity: 0.9 },
  art: { width: 120, height: 120, marginRight: -spacing.sm },
  iconCircle: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.onPrimarySubtle, alignItems: 'center', justifyContent: 'center' },
});

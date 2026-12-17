import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import ImageWithFallback from './ImageWithFallback';
import PressableScale from './PressableScale';
import { colors, radius, spacing } from '../../theme';

// Green banners are brand/fresh; orange banners are offers (orange = promotions).
const TONES = {
  green: {
    bg: colors.primaryTint,
    fg: colors.textPrimary,
    sub: colors.primaryDark,
    icon: 'leaf',
  },
  orange: {
    bg: colors.accentTint,
    fg: colors.textPrimary,
    sub: colors.accentText,
    icon: 'pricetag',
  },
};

/**
 * Featured promo cards from the backend (reference: "Featured this week" / "Enjoy up to 60% OFF"
 * cards with the next one peeking). Backend title + subtitle and a dark "Shop now" pill on the
 * left, the banner artwork (imageUrl) on the right; springs on press.
 */
export default function BannerCarousel({ banners = [], onPress }) {
  const { t } = useTranslation();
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
          <PressableScale
            onPress={item.target ? () => onPress?.(item) : undefined}
            disabled={!item.target}
            accessibilityRole={item.target ? 'button' : 'text'}
            accessibilityLabel={[item.promoLabel, item.title, item.subtitle].filter(Boolean).join('. ')}
            scaleTo={0.98}
            style={[styles.card, { width: cardWidth, backgroundColor: tone.bg }]}
          >
            <View style={styles.text}>
              {item.promoLabel ? (
                <View style={styles.promo}>
                  <AppText variant="micro" weight="semibold" color={colors.dark} numberOfLines={1}>
                    {item.promoLabel}
                  </AppText>
                </View>
              ) : null}
              <AppText variant="h2" color={tone.fg} numberOfLines={2}>
                {item.title}
              </AppText>
              {item.subtitle ? (
                <AppText variant="bodySm" weight="semibold" color={tone.sub} numberOfLines={2} style={styles.sub}>
                  {item.subtitle}
                </AppText>
              ) : null}
              {item.target ? (
                <View style={styles.cta}>
                  <AppText variant="label" color={colors.textOnPrimary}>
                    {t('home.shopNow')}
                  </AppText>
                </View>
              ) : null}
            </View>
            {item.imageUrl ? (
              <ImageWithFallback uri={item.imageUrl} style={styles.art} fallbackIcon={tone.icon} iconColor={tone.fg} />
            ) : (
              <View style={styles.iconCircle}>
                <Ionicons name={tone.icon} size={40} color={tone.fg} />
              </View>
            )}
          </PressableScale>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md, paddingRight: spacing.screen },
  card: {
    height: 150,
    borderRadius: radius.xl,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    overflow: 'hidden',
  },
  text: { flex: 1 },
  promo: { alignSelf: 'flex-start', marginBottom: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: colors.accent },
  sub: { marginTop: spacing.xs },
  cta: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    backgroundColor: colors.dark,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  art: { width: 128, height: 128, marginRight: -spacing.sm },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

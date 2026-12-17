import { ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppText from '../common/AppText';
import ImageWithFallback from '../common/ImageWithFallback';
import PressableScale from '../common/PressableScale';
import { colors, radius, spacing } from '../../theme';

/**
 * Horizontal "ticket" chips under the hero (reference: "Home & kitchen finds · Enjoy up to 60%
 * OFF"). One chip per backend banner: thumbnail, title, subtitle; the notches on both ends give
 * the coupon look. Renders nothing when the backend sends no banners.
 */
export default function OfferStrip({ banners = [], onPress }) {
  if (!banners.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {banners.map((b) => (
        <PressableScale key={b.id} onPress={b.target ? () => onPress?.(b) : undefined} disabled={!b.target} accessibilityRole={b.target ? 'button' : 'text'} accessibilityLabel={[b.promoLabel, b.title, b.subtitle].filter(Boolean).join('. ')} style={styles.chip}>
          <View style={styles.thumb}>
            <ImageWithFallback uri={b.imageUrl} style={styles.thumbImg} fallbackIcon="pricetag" iconColor={colors.accentText} iconSize={18} />
          </View>
          <View style={styles.text}>
            <AppText variant="label" numberOfLines={1}>
              {b.title}
            </AppText>
            {b.promoLabel || b.subtitle ? (
              <AppText variant="micro" weight="semibold" color={colors.accentText} numberOfLines={1}>
                {b.promoLabel || b.subtitle}
              </AppText>
            ) : null}
          </View>
          {b.target ? <Ionicons name="chevron-forward" size={14} color={colors.textMuted} /> : null}
          <View style={[styles.notch, styles.notchLeft]} />
          <View style={[styles.notch, styles.notchRight]} />
        </PressableScale>
      ))}
    </ScrollView>
  );
}

const NOTCH = 10;

const styles = StyleSheet.create({
  row: { gap: spacing.sm, paddingHorizontal: spacing.screen },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentTint,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    width: 236,
    overflow: 'hidden',
  },
  thumb: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: { width: 34, height: 34 },
  text: { flex: 1 },
  // Half-circles cut into both short edges, filled with the header green behind the chip.
  notch: {
    position: 'absolute',
    top: '50%',
    marginTop: -NOTCH / 2,
    width: NOTCH,
    height: NOTCH,
    borderRadius: NOTCH / 2,
    backgroundColor: colors.primaryDark,
  },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
});

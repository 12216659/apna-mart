import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import ImageWithFallback from '../common/ImageWithFallback';
import PressableScale from '../common/PressableScale';
import { categoryIcon } from '../../utils/categoryIcon';
import { colors, radius, spacing } from '../../theme';
import TopDealsCarousel from './TopDealsCarousel';

/**
 * Hero block on the green header (reference: the sale panel with one tall product tile beside a
 * 2×2 grid of category tiles). Left: the backend's top deals of the last 5 days, auto-scrolling.
 * Right: four categories. Nothing here is invented – it is a re-arrangement of GET /home data.
 */
export default function DealHero({ topDeals = [], categories = [], onOpenProduct, onOpenCategory }) {
  const { t } = useTranslation();
  const tiles = categories.slice(0, 4);
  if (!topDeals.length && !tiles.length) return null;

  return (
    <View style={styles.row}>
      {topDeals.length ? (
        <View style={styles.bigWrap}>
          <TopDealsCarousel deals={topDeals} onOpenProduct={onOpenProduct} />
        </View>
      ) : null}
      <View style={styles.grid}>
        {tiles.map((c) => (
          <PressableScale key={c.id} onPress={() => onOpenCategory(c)} accessibilityRole="button" accessibilityLabel={c.name} containerStyle={styles.tileWrap} style={styles.tile}>
            <View style={styles.tileHead}>
              <AppText variant="micro" weight="extrabold" color={colors.textPrimary} numberOfLines={2} style={styles.tileName}>
                {c.name}
              </AppText>
            </View>
            <ImageWithFallback uri={c.imageUrl} style={styles.tileImg} fallbackIcon={categoryIcon(c.slug)} iconColor={colors.primaryDark} />
            <View style={styles.tileCta}>
              <AppText variant="micro" weight="extrabold" color={colors.textOnPrimary}>
                {t('home.shopCategory')}
              </AppText>
              <Ionicons name="chevron-forward" size={10} color={colors.textOnPrimary} />
            </View>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

const GAP = spacing.sm;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: GAP },
  bigWrap: { width: '36%' },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tileWrap: { width: '47.5%', flexGrow: 1 },
  tile: {
    flex: 1,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: radius.lg,
    padding: spacing.sm,
    minHeight: 114,
    overflow: 'hidden',
  },
  tileHead: { minHeight: 26 },
  tileName: { lineHeight: 13 },
  tileImg: { width: '68%', height: 54, marginTop: 2, alignSelf: 'flex-end' },
  tileCta: {
    position: 'absolute',
    left: spacing.sm,
    bottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});

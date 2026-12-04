import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import AppText from '../common/AppText';
import ImageWithFallback from '../common/ImageWithFallback';
import { discountPercent, formatCurrency } from '../../utils/format';
import { colors, radius, shadows, spacing } from '../../theme';

const AUTO_MS = 3500;

/**
 * Hero "Top deals · last 5 days" tile: pages through GET /home `topDeals` (≤5, chosen and ordered by
 * the backend) one product at a time. Auto-advances every few seconds and loops; a manual swipe
 * restarts the timer; auto-play is off when the OS asks for reduced motion. Dots show the position.
 */
export default function TopDealsCarousel({ deals = [], onOpenProduct }) {
  const { t } = useTranslation();
  const scroller = useRef(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const count = deals.length;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => alive && setReduceMotion(Boolean(v)));
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduceMotion);
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  // One timeout per shown slide: any index change (auto or swipe) restarts the countdown.
  useEffect(() => {
    if (count < 2 || !width || reduceMotion) return undefined;
    const id = setTimeout(() => {
      const next = (index + 1) % count;
      scroller.current?.scrollTo({ x: next * width, animated: true });
      setIndex(next);
    }, AUTO_MS);
    return () => clearTimeout(id);
  }, [index, count, width, reduceMotion]);

  if (!count) return null;

  const onScroll = (e) => {
    if (!width) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index && i >= 0 && i < count) setIndex(i);
  };

  return (
    <View style={[styles.card, shadows.soft]} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} testID="home-top-deals">
      <AppText variant="micro" weight="extrabold" color={colors.primaryDark} align="center" style={styles.kicker}>
        {t('home.topDealsKicker')}
      </AppText>
      {width ? (
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          style={styles.flex}
          accessibilityRole="adjustable"
          accessibilityLabel={t('home.topDealsKicker')}
        >
          {deals.map((d, i) => {
            const off = discountPercent(d.price, d.mrp);
            return (
              <Pressable
                key={d.id}
                onPress={() => onOpenProduct(d)}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.dealN', { n: i + 1, count })}: ${d.name}, ${formatCurrency(d.price)}`}
                style={({ pressed }) => [styles.slide, { width }, pressed && styles.pressed]}
                testID={`home-top-deal-${i}`}
              >
                {off > 0 ? (
                  <View style={styles.offPill}>
                    <AppText variant="label" weight="extrabold" color={colors.textPrimary}>
                      {t('product.offTag', { percent: off })}
                    </AppText>
                  </View>
                ) : null}
                <AppText variant="bodySm" weight="bold" align="center" numberOfLines={2} style={styles.name}>
                  {d.name}
                </AppText>
                <ImageWithFallback uri={d.imageUrl} style={styles.img} fallbackIcon="basket-outline" iconColor={colors.primaryDark} />
                <View style={styles.price}>
                  <AppText variant="price">{formatCurrency(d.price)}</AppText>
                  {d.mrp != null && Number(d.mrp) > Number(d.price) ? (
                    <AppText variant="caption" color={colors.textMuted} style={styles.mrp}>
                      {formatCurrency(d.mrp)}
                    </AppText>
                  ) : null}
                </View>
                {d.storeName ? (
                  <AppText variant="micro" weight="semibold" color={colors.primary} align="center" numberOfLines={1} style={styles.store}>
                    {d.storeName}
                  </AppText>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.flex} />
      )}
      {count > 1 ? (
        <View style={styles.dots} importantForAccessibility="no-hide-descendants">
          {deals.map((d, i) => (
            <View key={d.id} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    minHeight: 236,
    overflow: 'hidden',
  },
  flex: { flex: 1 },
  kicker: { letterSpacing: 0.8, marginTop: 2, paddingHorizontal: spacing.xs },
  slide: { alignItems: 'center', paddingHorizontal: spacing.sm },
  pressed: { opacity: 0.85 },
  offPill: {
    marginTop: spacing.xs,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  name: { marginTop: spacing.xs, minHeight: 34 },
  img: { width: '100%', flex: 1, minHeight: 84, marginVertical: spacing.xs },
  price: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  mrp: { textDecorationLine: 'line-through', marginLeft: spacing.xs },
  store: { marginTop: 1 },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 4,
    marginTop: spacing.xs,
  },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { width: 14, backgroundColor: colors.primary },
});

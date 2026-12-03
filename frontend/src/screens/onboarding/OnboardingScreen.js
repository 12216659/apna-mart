// Three intro pages with Skip / Next / Get Started and page indicators.
// Completion is stored locally (AsyncStorage) so it is shown only once per install.
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Illustration, Screen } from '../../components/common';
import { useAuth } from '../../context/AuthContext';
import { colors, radius, spacing } from '../../theme';

const SLIDES = [
  { key: 's1', scene: 'stores' },
  { key: 's2', scene: 'essentials' },
  { key: 's3', scene: 'delivery' },
];

export default function OnboardingScreen({ navigation }) {
  const { t } = useTranslation();
  const { completeOnboarding } = useAuth();
  const { width } = useWindowDimensions();
  const listRef = useRef(null);
  const [index, setIndex] = useState(0);
  const last = index === SLIDES.length - 1;

  const finish = async () => {
    navigation.replace('Landing');
    await completeOnboarding();
  };

  const goTo = (i) => {
    listRef.current?.scrollToIndex({ index: i, animated: true });
    setIndex(i);
  };

  return (
    <Screen padded={false} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.top}>
        {!last ? (
          <Pressable onPress={finish} hitSlop={12} accessibilityRole="button" style={styles.skip}>
            <AppText variant="bodyMedium" color={colors.textSecondary}>
              {t('onboarding.skip')}
            </AppText>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        ref={listRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.key}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => (
          <View style={[styles.slide, { width }]} accessibilityLabel={t('onboarding.page', { current: i + 1, total: SLIDES.length })}>
            <Illustration scene={item.scene} size={Math.min(width * 0.72, 300)} />
            <AppText variant="h1" align="center" style={styles.title} accessibilityRole="header">
              {t(`onboarding.${item.key}Title`)}
            </AppText>
            <AppText variant="body" color={colors.textSecondary} align="center" style={styles.body}>
              {t(`onboarding.${item.key}Body`)}
            </AppText>
          </View>
        )}
      />

      <View style={styles.bottom}>
        <View style={styles.dots} accessibilityRole="adjustable" accessibilityLabel={t('onboarding.page', { current: index + 1, total: SLIDES.length })}>
          {SLIDES.map((s, i) => (
            <View key={s.key} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
        <Button
          title={last ? t('onboarding.getStarted') : t('onboarding.next')}
          iconRight={last ? undefined : 'arrow-forward'}
          onPress={last ? finish : () => goTo(index + 1)}
          testID="onboarding-next"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { height: 48, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: spacing.screen },
  skip: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm },
  slide: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl },
  title: { marginTop: spacing.xxxl, maxWidth: 360 },
  body: { marginTop: spacing.md, maxWidth: 340 },
  bottom: { paddingHorizontal: spacing.screen, paddingBottom: spacing.lg, gap: spacing.xl, width: '100%', maxWidth: 520, alignSelf: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: colors.border },
  dotActive: { width: 24, backgroundColor: colors.primary },
});

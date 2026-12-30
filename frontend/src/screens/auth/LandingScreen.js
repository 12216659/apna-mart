// Landing: brand, hero, value proposition, Get Started / Login, and partner entry points.
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Illustration, LanguageMenu, Logo, OptionRow, SectionHeader } from '../../components/common';
import env from '../../config/env';
import { isCodeWaiting } from '../../hooks/usePhoneOtp';
import { colors, radius, spacing } from '../../theme';

// Delivery partner sign-up is hidden for now. Set to true to show the row again.
const SHOW_DELIVER_CTA = false;

export default function LandingScreen({ navigation }) {
  const { t } = useTranslation();

  // The page was loaded again while the customer read the SMS: back to where the code goes.
  useEffect(() => {
    if (!isCodeWaiting('phone_login')) return undefined;
    const timer = setTimeout(() => navigation.navigate('Login'), 0); // the navigator is still starting up
    return () => clearTimeout(timer);
  }, [navigation]);

  return (
    <SafeAreaView style={styles.root} edges={['bottom', 'left', 'right']}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <SafeAreaView edges={['top']}>
            <View style={styles.heroTop}>
              {/* Dev builds only: long-press the logo to open the component gallery. */}
              <Pressable onLongPress={env.enableDevTools ? () => navigation.navigate('DevGallery') : undefined} delayLongPress={800} accessible={false}>
                <Logo inverse size={36} showName={false} />
              </Pressable>
              <AppText variant="h2" color={colors.textOnPrimary} style={styles.brand}>
                {t('app.name')}
              </AppText>
              <LanguageMenu onDark />
            </View>
          </SafeAreaView>
          <AppText variant="body" weight="semibold" color={colors.onPrimaryMuted} style={styles.tagline}>
            {t('app.tagline')}
          </AppText>
          <View style={styles.illustration}>
            <Illustration scene="hero" size={220} />
          </View>
        </View>

        <View style={styles.content}>
          <AppText variant="display" accessibilityRole="header">
            {t('landing.heading')}
          </AppText>
          <AppText variant="body" color={colors.textSecondary} style={styles.body}>
            {t('landing.body')}
          </AppText>

          <View style={styles.actions}>
            <Button title={t('landing.getStarted')} iconRight="arrow-forward" onPress={() => navigation.navigate('Signup')} testID="landing-get-started" />
            <Button title={t('auth.login')} variant="outline" onPress={() => navigation.navigate('Login')} testID="landing-login" />
          </View>

          <SectionHeader title={t('landing.partnerTitle')} />
          <OptionRow icon="storefront-outline" label={t('landing.sellCta')} onPress={() => navigation.navigate('ShopManagerOptions')} testID="landing-sell" />
          {SHOW_DELIVER_CTA && (
            <OptionRow icon="bicycle-outline" label={t('landing.deliverCta')} onPress={() => navigation.navigate('DeliveryRegister')} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, paddingBottom: spacing.xxxl },
  hero: {
    backgroundColor: colors.headerTop,
    borderBottomLeftRadius: radius.header,
    borderBottomRightRadius: radius.header,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
  },
  brand: { marginLeft: spacing.sm, flex: 1, letterSpacing: 1 },
  tagline: { marginTop: spacing.sm },
  illustration: { alignItems: 'center', marginTop: spacing.md },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.xxl,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  body: { marginTop: spacing.sm },
  actions: { gap: spacing.md, marginTop: spacing.xxl },
});

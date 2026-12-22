// Landing: brand, hero, value proposition, Get Started / Login, and partner entry points.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText, Button, Card, Illustration, LanguageMenu, Logo, SectionHeader } from '../../components/common';
import env from '../../config/env';
import { colors, radius, spacing } from '../../theme';

// Delivery partner sign-up is hidden for now. Set to true to show the row again.
const SHOW_DELIVER_CTA = false;

function PartnerRow({ icon, label, onPress }) {
  return (
    <Card onPress={onPress} style={styles.partner} padded={false} accessibilityLabel={label}>
      <View style={styles.partnerIcon}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <AppText variant="bodyMedium" style={styles.flex}>
        {label}
      </AppText>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Card>
  );
}

export default function LandingScreen({ navigation }) {
  const { t } = useTranslation();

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
          <PartnerRow icon="storefront-outline" label={t('landing.sellCta')} onPress={() => navigation.navigate('ShopkeeperRegister')} />
          {SHOW_DELIVER_CTA && (
            <PartnerRow icon="bicycle-outline" label={t('landing.deliverCta')} onPress={() => navigation.navigate('DeliveryRegister')} />
          )}
          <PartnerRow icon="document-text-outline" label={t('landing.applicationStatusCta')} onPress={() => navigation.navigate('ShopApplicationStatus')} />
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
  partner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  partnerIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  flex: { flex: 1 },
});

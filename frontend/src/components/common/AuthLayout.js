import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import IconButton from './IconButton';
import Logo from './Logo';
import { OnBrandContext } from './layoutContext';
import { colors, radius, shadows, spacing } from '../../theme';

/**
 * Shared shell for login / signup / OTP / password / partner registration (identity v3): a green
 * brand hero like the Home header (back button, white logo mark, title, subtitle) with rounded
 * bottom corners, and the form on a white card that overlaps the hero. Keyboard-aware scroll,
 * optional sticky footer.
 */
export default function AuthLayout({ title, subtitle, back = true, brand = true, children, footer }) {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const canGoBack = back && navigation.canGoBack();
  return (
    <SafeAreaView style={styles.root} edges={['left', 'right', 'bottom']}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <OnBrandContext.Provider value>
            <View style={[styles.hero, { paddingTop: insets.top + spacing.sm }]}>
              <View style={styles.inner}>
                <View style={styles.heroTop}>
                  {canGoBack ? <IconButton icon="chevron-back" size={40} accessibilityLabel={t('common.back')} onPress={() => navigation.goBack()} /> : <View style={styles.backGap} />}
                </View>
                {brand ? (
                  <View style={styles.brand}>
                    <Logo size={44} inverse showName={false} />
                    <AppText variant="micro" weight="extrabold" color={colors.onPrimaryMuted} style={styles.wordmark}>
                      {t('home.brand')}
                    </AppText>
                  </View>
                ) : null}
                <AppText variant="display" color={colors.textOnPrimary} accessibilityRole="header">
                  {title}
                </AppText>
                {subtitle ? (
                  <AppText variant="body" color={colors.onPrimaryMuted} style={styles.subtitle}>
                    {subtitle}
                  </AppText>
                ) : null}
              </View>
            </View>
          </OnBrandContext.Provider>
          <View style={[styles.inner, styles.cardWrap]}>
            <View style={[styles.card, shadows.soft]}>{children}</View>
          </View>
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, paddingBottom: spacing.xxl },
  hero: {
    backgroundColor: colors.headerTop,
    borderBottomLeftRadius: radius.header,
    borderBottomRightRadius: radius.header,
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xxxl + spacing.lg, // room for the overlapping form card
  },
  inner: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  heroTop: {
    minHeight: 44,
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  backGap: { height: 40 },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  wordmark: { letterSpacing: 1.6 },
  subtitle: { marginTop: spacing.xs },
  cardWrap: { paddingHorizontal: spacing.screen, marginTop: -spacing.xxxl },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
});

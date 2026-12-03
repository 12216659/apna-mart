import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import AppText from './AppText';
import Header from './Header';
import Logo from './Logo';
import { colors, spacing } from '../../theme';

/**
 * Shared shell for login / signup / OTP / password screens: back button, small brand mark,
 * title + subtitle, keyboard-aware scroll, optional sticky footer.
 */
export default function AuthLayout({ title, subtitle, back = true, brand = true, children, footer }) {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.inner}>
            {back ? <Header back large={false} /> : <View style={styles.topGap} />}
            {brand ? (
              <View style={styles.brand}>
                <Logo size={44} showName={false} />
              </View>
            ) : null}
            <AppText variant="display" accessibilityRole="header">
              {title}
            </AppText>
            {subtitle ? (
              <AppText variant="body" color={colors.textSecondary} style={styles.subtitle}>
                {subtitle}
              </AppText>
            ) : null}
            <View style={styles.body}>{children}</View>
          </View>
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, paddingHorizontal: spacing.screen, paddingBottom: spacing.xxl },
  inner: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  topGap: { height: spacing.xxl },
  brand: { alignItems: 'flex-start', marginBottom: spacing.lg },
  subtitle: { marginTop: spacing.xs },
  body: { marginTop: spacing.xl },
  footer: { paddingHorizontal: spacing.screen, paddingVertical: spacing.md, alignItems: 'center' },
});

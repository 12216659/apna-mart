import { StyleSheet, View } from 'react-native';
import { useContext } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import AppText from './AppText';
import IconButton from './IconButton';
import { OnBrandContext, useScreenLayout } from './layoutContext';
import { colors, radius, spacing } from '../../theme';

/**
 * Brand header (identity v3, from the Home header): solid green bar that bleeds to the screen edges
 * and under the status bar, rounded bottom corners, white extra-bold title + muted subtitle,
 * frosted back button, right-side actions. Anything rendered inside (actions, `children` such as
 * a search bar or chips) gets on-green styling via OnBrandContext.
 * `large` = h1 title (tab roots); otherwise h2 (pushed screens). `center` replaces the title block
 * (e.g. the Search screen's input next to the back button).
 */
export default function Header({ title, subtitle, back = false, onBack, right, large = true, center, children, style }) {
  const navigation = useContext(NavigationContext); // optional: Header also renders outside a navigator
  const { t } = useTranslation();
  const { padX, topInset } = useScreenLayout();
  const canGoBack = back && (onBack || navigation?.canGoBack());

  return (
    <OnBrandContext.Provider value>
      <StatusBar style="light" />
      <View
        style={[
          styles.bar,
          {
            marginHorizontal: -padX,
            marginTop: -topInset,
            paddingTop: topInset + spacing.sm,
            paddingHorizontal: spacing.screen,
          },
          style,
        ]}
      >
        <View style={styles.row}>
          {canGoBack ? <IconButton icon="chevron-back" size={40} accessibilityLabel={t('common.back')} onPress={onBack || (() => navigation?.goBack())} style={styles.back} /> : null}
          <View style={styles.titles}>
            {center}
            {!center && title ? (
              <AppText variant={large ? 'h1' : 'h2'} color={colors.textOnPrimary} numberOfLines={2} accessibilityRole="header">
                {title}
              </AppText>
            ) : null}
            {subtitle ? (
              <AppText variant="caption" weight="semibold" color={colors.onPrimaryMuted} numberOfLines={1} style={styles.subtitle}>
                {subtitle}
              </AppText>
            ) : null}
          </View>
          {right ? <View style={styles.right}>{right}</View> : null}
        </View>
        {children ? <View style={styles.extra}>{children}</View> : null}
      </View>
    </OnBrandContext.Provider>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.headerTop,
    borderBottomLeftRadius: radius.header,
    borderBottomRightRadius: radius.header,
    paddingBottom: spacing.lg,
    marginBottom: spacing.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  back: { marginRight: spacing.md },
  titles: { flex: 1 },
  subtitle: { marginTop: 1 },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginLeft: spacing.sm,
  },
  extra: { marginTop: spacing.md },
});

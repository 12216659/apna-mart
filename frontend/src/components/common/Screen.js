import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { ScreenLayoutContext, useSafeInsets } from './layoutContext';
import { colors, spacing } from '../../theme';

/**
 * Layout wrapper for every screen: safe area, background, optional scroll, consistent padding.
 * Use `edges={['top']}` on tab screens (tab bar handles the bottom inset).
 */
export default function Screen({
  children,
  scroll = false,
  padded = true,
  background = colors.background,
  edges = ['top', 'left', 'right'],
  statusBar = 'dark',
  contentStyle,
  refreshControl,
  keyboardShouldPersistTaps = 'handled',
  testID,
}) {
  const insets = useSafeInsets();
  const inner = { paddingHorizontal: padded ? spacing.screen : 0 };
  // Lets a brand <Header> bleed to the screen edges and up under the status bar (Home look).
  const layout = {
    padX: padded ? spacing.screen : 0,
    topInset: edges.includes('top') ? insets.top : 0,
  };
  return (
    <ScreenLayoutContext.Provider value={layout}>
      <SafeAreaView style={[styles.root, { backgroundColor: background }]} edges={edges} testID={testID}>
        <StatusBar style={statusBar} />
        {scroll ? (
          <ScrollView
            contentContainerStyle={[inner, styles.scrollContent, contentStyle]}
            refreshControl={refreshControl}
            keyboardShouldPersistTaps={keyboardShouldPersistTaps}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.root, inner, contentStyle]}>{children}</View>
        )}
      </SafeAreaView>
    </ScreenLayoutContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xxxl, flexGrow: 1 },
});

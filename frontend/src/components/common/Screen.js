import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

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
  const inner = { paddingHorizontal: padded ? spacing.screen : 0 };
  return (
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
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xxxl, flexGrow: 1 },
});
